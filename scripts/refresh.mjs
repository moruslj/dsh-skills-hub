#!/usr/bin/env node
// Rebuild this curated skill collection from sources.json.
// Usage:
//   node scripts/refresh.mjs                 # reproduce the commits pinned in sources.json
//   node scripts/refresh.mjs --update        # fetch the latest commit of each source ref, then rebuild
//   node scripts/refresh.mjs --upstream DIR  # reuse existing partial git clones under DIR
//
// Requires Node.js 18+ and git. Only git, node built-ins and GitHub's public endpoints are used.

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES_FILE = join(ROOT, 'sources.json');
const ZH_FILE = join(ROOT, 'zh.json');
const SKILLS_OUT = join(ROOT, 'skills');
const LICENSES_OUT = join(ROOT, 'licenses');
const CACHE_DIR = join(ROOT, '.cache', 'upstream');
const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LIMIT_FILE_COUNT = 10000;
const LIMIT_TOTAL_BYTES = 64 * 1024 * 1024;
const LIMIT_REPO_ARCHIVE = 32 * 1024 * 1024;

const argv = process.argv.slice(2);
let update = false;
let upstreamRoot = null;
let help = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--update') update = true;
  else if (argv[i] === '--upstream') upstreamRoot = resolve(argv[++i] || '');
  else if (argv[i] === '--help' || argv[i] === '-h') help = true;
  else throw new Error(`Unknown argument: ${argv[i]}`);
}
if (help) {
  console.log('Usage: node scripts/refresh.mjs [--update] [--upstream <dir>]');
  process.exit(0);
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function git(cwd, gitArgs, { allowFail = false } = {}) {
  try {
    return execFileSync('git', ['-C', cwd, ...gitArgs], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      maxBuffer: 128 * 1024 * 1024,
    });
  } catch (error) {
    if (allowFail) return null;
    const stderr = String(error && error.stderr ? error.stderr : '').trim();
    throw new Error(`git ${gitArgs.join(' ')} failed: ${stderr || (error && error.message)}`);
  }
}

function gitRetry(cwd, gitArgs, attempts = 4) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return git(cwd, gitArgs);
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        console.error(`  retry ${attempt}/${attempts - 1} (${gitArgs[0]}): ${String(error.message).split('\n')[0]}`);
        sleep(1500 * attempt);
      }
    }
  }
  throw lastError;
}

function hasCommit(repoDir, sha) {
  try {
    execFileSync('git', ['-C', repoDir, 'cat-file', '-e', `${sha}^{commit}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function ensureRepo(src) {
  const repoDir = upstreamRoot ? join(upstreamRoot, src.key) : join(CACHE_DIR, src.key);
  if (!existsSync(join(repoDir, '.git'))) {
    if (upstreamRoot) throw new Error(`--upstream ${repoDir} does not exist or is not a git clone`);
    mkdirSync(dirname(repoDir), { recursive: true });
    rmSync(repoDir, { recursive: true, force: true });
    console.error(`cloning ${src.repo} ...`);
    gitRetry(dirname(repoDir), [
      'clone', '--filter=blob:none', '--no-checkout', '--depth', '1',
      `https://github.com/${src.repo}.git`, repoDir,
    ]);
  }
  // Clean stale locks left by interrupted git runs.
  for (const lock of ['index.lock', 'shallow.lock', 'config.lock', 'info/sparse-checkout.lock']) {
    const lockPath = join(repoDir, '.git', ...lock.split('/'));
    if (existsSync(lockPath)) rmSync(lockPath, { force: true });
  }
  return repoDir;
}

function resolveCommit(repoDir, src) {
  if (update) {
    gitRetry(repoDir, ['fetch', '--depth', '1', 'origin', src.ref]);
    return git(repoDir, ['rev-parse', 'FETCH_HEAD']).trim();
  }
  const pinned = src.commit;
  if (!pinned) {
    gitRetry(repoDir, ['fetch', '--depth', '1', 'origin', src.ref]);
    return git(repoDir, ['rev-parse', 'FETCH_HEAD']).trim();
  }
  if (hasCommit(repoDir, pinned)) return pinned;
  // A fresh cache clone only has the current tip; try fetching the pinned commit directly.
  git(repoDir, ['fetch', '--depth', '1', 'origin', '--', pinned], { allowFail: true });
  if (hasCommit(repoDir, pinned)) return pinned;
  gitRetry(repoDir, ['fetch', '--depth', '1', 'origin', src.ref]);
  if (hasCommit(repoDir, pinned)) return pinned;
  throw new Error(`${src.repo}: pinned commit ${pinned} is not available (run with --update?)`);
}

// ----- frontmatter helpers (mirrors the parsing rules used by DSH Skills Manager) -----

function decodeScalar(value) {
  const s = String(value == null ? '' : value).trim();
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    try {
      const parsed = JSON.parse(s);
      if (typeof parsed === 'string') return parsed;
    } catch { /* ignore */ }
  }
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

function parseFrontmatter(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  if (!lines.length || lines[0].trim() !== '---') return null;
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') { end = i; break; }
  }
  if (end < 0) return null;
  const map = Object.create(null);
  for (let i = 1; i < end; i++) {
    const m = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const raw = m[2];
    const block = /^([>|])(?:([1-9])[-+]?|[-+]([1-9])?)?\s*$/.exec(raw);
    if (block) {
      const content = [];
      while (i + 1 < end && (/^\s/.test(lines[i + 1]) || lines[i + 1] === '')) {
        i++;
        content.push(lines[i]);
      }
      const nonEmpty = content.filter((line) => line.trim() !== '');
      const indent = nonEmpty.length
        ? Math.min(...nonEmpty.map((line) => (/^\s*/.exec(line) || [''])[0].length))
        : Infinity;
      const normalized = content.map((line) =>
        Number.isFinite(indent) ? line.slice(Math.min(indent, line.length)) : line);
      map[m[1]] = block[1] === '>'
        ? normalized.join(' ').replace(/\s+/g, ' ').trim()
        : normalized.join('\n').trim();
    } else {
      map[m[1]] = decodeScalar(raw);
    }
  }
  return { lines, end, map };
}

// Prefix the description with Chinese keywords and keep the original English description.
// The rewrite uses a folded YAML block scalar, which every YAML parser (and DSH) accepts.
function injectZh(text, zh) {
  const parsed = parseFrontmatter(text);
  if (!parsed) throw new Error('SKILL.md has no YAML frontmatter');
  const { lines, end, map } = parsed;
  let start = -1;
  for (let i = 1; i < end; i++) {
    if (/^description\s*:/.test(lines[i])) { start = i; break; }
  }
  if (start < 0) throw new Error('SKILL.md frontmatter has no description');
  let stop = start + 1;
  while (stop < end && (lines[stop] === '' || /^\s/.test(lines[stop]))) stop++;
  const desc = String(map.description || '').replace(/\s+/g, ' ').trim();
  if (!desc) throw new Error('description is empty');
  if (desc.includes('\uFFFD')) throw new Error('description contains invalid characters');
  const textOut = `中文关键词：${zh}。 ${desc}`;
  const block = ['description: >-', `  ${textOut}`];
  return [...lines.slice(0, start), ...block, ...lines.slice(stop)].join('\n');
}

// ----- file helpers -----

function copyDir(src, dst) {
  mkdirSync(dst, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const from = join(src, entry.name);
    const to = join(dst, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else if (entry.isFile()) writeFileSync(to, readFileSync(from));
  }
}

function countTree(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countTree(full);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files++;
      bytes += statSync(full).size;
    }
  }
  return { files, bytes };
}

const CATEGORY_ORDER = ['engineering', 'marketing', 'productivity', 'design', 'security'];
const CATEGORY_META = {
  engineering: { zh: '工程开发', desc: '写代码、代码审查、调试、架构、Git 与交付流程' },
  marketing: { zh: '营销增长', desc: '内容、SEO、广告、转化、公关、增长与定价' },
  productivity: { zh: '效率写作', desc: '需求梳理、教学、交接、去 AI 味与面向 Agent 的写作' },
  design: { zh: '设计文案', desc: '网页视觉设计、界面文案与落地页' },
  security: { zh: '安全审计', desc: '代码、API、CLI 的安全审计' },
};

// ----- main -----

const sourcesDoc = JSON.parse(readFileSync(SOURCES_FILE, 'utf8'));
const zhMap = JSON.parse(readFileSync(ZH_FILE, 'utf8'));
const records = [];
const seenNames = new Map();

rmSync(SKILLS_OUT, { recursive: true, force: true });
rmSync(LICENSES_OUT, { recursive: true, force: true });
mkdirSync(SKILLS_OUT, { recursive: true });
mkdirSync(LICENSES_OUT, { recursive: true });

let sourcesChanged = false;
for (const src of sourcesDoc.sources) {
  console.error(`\n== ${src.key} (${src.repo}) ==`);
  const repoDir = ensureRepo(src);
  const commit = resolveCommit(repoDir, src);
  if (commit !== src.commit) {
    src.commit = commit;
    sourcesChanged = true;
  }
  const selected = src.items.map((item) => item.path);
  git(repoDir, ['sparse-checkout', 'init', '--cone'], { allowFail: true });
  gitRetry(repoDir, ['sparse-checkout', 'set', ...selected]);
  gitRetry(repoDir, ['checkout', '--force', commit]);
  console.error(`  commit ${commit.slice(0, 10)}`);

  const licensePath = join(repoDir, ...String(src.licenseFile || 'LICENSE').split('/'));
  if (!existsSync(licensePath)) throw new Error(`${src.key}: license file not found at ${licensePath}`);
  const licenseText = readFileSync(licensePath, 'utf8');
  writeFileSync(join(LICENSES_OUT, `${src.key}-LICENSE.txt`), licenseText);
  const copyright = (licenseText.match(/^Copyright\b.*$/gim) || [])
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' / ') || '见许可证全文';

  for (const item of src.items) {
    if (!CATEGORY_ORDER.includes(item.category)) {
      throw new Error(`${src.key}: unknown category ${item.category}`);
    }
    const srcDir = join(repoDir, ...item.path.split('/'));
    const skillFile = join(srcDir, 'SKILL.md');
    if (!existsSync(skillFile)) throw new Error(`${src.key}: missing ${item.path}/SKILL.md`);
    const raw = readFileSync(skillFile, 'utf8');
    const parsed = parseFrontmatter(raw);
    const name = String((parsed && parsed.map.name) || '').trim();
    const description = String((parsed && parsed.map.description) || '').trim();
    if (!KEBAB_RE.test(name) || name.length > 100) {
      throw new Error(`${src.key}: invalid skill name "${name}" at ${item.path}`);
    }
    if (!description) throw new Error(`${src.key}: ${item.path} has no description`);
    if (seenNames.has(name)) {
      throw new Error(`duplicate skill name "${name}" (${seenNames.get(name)} and ${src.key}:${item.path})`);
    }
    const zh = zhMap[name];
    if (!zh) throw new Error(`zh.json has no entry for skill "${name}"`);

    const destDir = join(SKILLS_OUT, item.category, name);
    copyDir(srcDir, destDir);
    writeFileSync(join(destDir, 'SKILL.md'), injectZh(raw, zh));

    const upstreamUrl = `https://github.com/${src.repo}/tree/${commit}/${item.path}`;
    const notice = [
      `# 来源与许可 / Source & License`,
      '',
      `本技能来自开源项目 **${src.repo}**。`,
      '',
      `- 上游仓库：https://github.com/${src.repo}`,
      `- 上游路径：\`${item.path}\``,
      `- 收录版本：commit \`${commit}\``,
      `- 许可证：${src.license}`,
      `- 上游版权声明：${copyright}`,
      `- 上游链接：${upstreamUrl}`,
      '',
      '> 修改说明：为便于中文检索，本目录 `SKILL.md` 的 YAML frontmatter `description` 开头加入了中文关键词，原英文描述保留在后方；其余文件按上游原样收录。',
      '',
      '## 许可证全文 / Full License Text',
      '',
      '```text',
      licenseText.trim(),
      '```',
      '',
    ].join('\n');
    writeFileSync(join(destDir, 'NOTICE.md'), notice);

    records.push({ name, category: item.category, zh, description, src, path: item.path, commit, upstreamUrl });
    seenNames.set(name, `${src.key}:${item.path}`);
  }
}

// ----- write generated files -----

function writeCatalog() {
  const lines = [];
  const total = records.length;
  lines.push('# 技能目录 / Skill Catalog', '');
  lines.push(`> 共 **${total}** 个技能，来自 **${sourcesDoc.sources.length}** 个 MIT 许可的开源仓库。`);
  lines.push('> 「中文关键词」已追加到每个技能 `SKILL.md` 的 `description` 开头，可在 DSH 技能面板直接搜索中文。', '');
  lines.push('安装方式：把本仓库添加到 DSH「技能 → 发现 → 添加仓库」后搜索并安装，详见 [README.md](README.md)。', '');
  lines.push('| 分类 | 数量 | 说明 |', '| --- | ---: | --- |');
  for (const category of CATEGORY_ORDER) {
    const meta = CATEGORY_META[category];
    const count = records.filter((r) => r.category === category).length;
    lines.push(`| [${meta.zh}](#${category}) | ${count} | ${meta.desc} |`);
  }
  lines.push('');
  for (const category of CATEGORY_ORDER) {
    const meta = CATEGORY_META[category];
    const rows = records.filter((r) => r.category === category).sort((a, b) => a.name.localeCompare(b.name));
    lines.push(`## ${meta.zh} <a id="${category}"></a>（${rows.length}）`, '');
    lines.push(meta.desc, '');
    lines.push('| 技能 | 中文关键词 | 上游来源 |', '| --- | --- | --- |');
    for (const r of rows) {
      lines.push(`| [${r.name}](skills/${category}/${r.name}/SKILL.md) | ${r.zh} | [${r.src.repo}](${r.upstreamUrl}) |`);
    }
    lines.push('');
  }
  writeFileSync(join(ROOT, 'CATALOG.md'), lines.join('\n'));
}

function writeNotices() {
  const lines = [];
  lines.push('# 第三方声明 / Third-Party Notices', '');
  lines.push('本仓库收录的每个技能都来自公开的 GitHub 开源仓库，且上游仓库均采用 MIT 许可证。技能版权归各上游作者所有。');
  lines.push('本仓库只做以下两点修改：');
  lines.push('1. 在 `SKILL.md` frontmatter 的 `description` 开头追加中文关键词（原英文描述完整保留）；');
  lines.push('2. 为每个技能目录添加 `NOTICE.md` 来源与许可证说明。其余文件按上游原样收录。', '');
  lines.push('| 来源 | 上游仓库 | commit | 许可证 | 上游版权声明 | 技能数 | 许可证文件 |');
  lines.push('| --- | --- | --- | --- | --- | ---: | --- |');
  for (const src of sourcesDoc.sources) {
    const licensePath = join(LICENSES_OUT, `${src.key}-LICENSE.txt`);
    const licenseText = readFileSync(licensePath, 'utf8');
    const copyright = (licenseText.match(/^Copyright\b.*$/gim) || [])
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 2)
      .join(' / ') || '见许可证全文';
    lines.push(`| ${src.key} | [${src.repo}](https://github.com/${src.repo}) | \`${src.commit.slice(0, 12)}\` | ${src.license} | ${copyright} | ${src.items.length} | [\`licenses/${src.key}-LICENSE.txt\`](licenses/${src.key}-LICENSE.txt) |`);
  }
  lines.push('');
  lines.push('每个技能目录下的 `NOTICE.md` 都包含对应的完整许可证文本与上游链接，即使单独复制某个技能目录也能保留版权声明。', '');
  lines.push('## 未收录的仓库', '');
  lines.push('以下仓库没有明确的再分发许可证或体积超出技能管理器归档上限，因此只在这里给出链接，不复制其内容：');
  lines.push('- [anthropics/skills](https://github.com/anthropics/skills) —— 未声明标准开源许可证');
  lines.push('- [MichengAI/michengai-skills](https://github.com/MichengAI/michengai-skills) —— 未声明许可证');
  lines.push('- [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) —— 仅收录单独的 `taste-copywriting` 技能；完整仓库体积过大');
  lines.push('- [tt-a1i/archify](https://github.com/tt-a1i/archify) —— 技能目录体积过大，未收录');
  lines.push('');
  writeFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), lines.join('\n'));
}

function replaceBlock(text, name, inner) {
  const re = new RegExp(`<!-- ${name}:START -->[\\s\\S]*?<!-- ${name}:END -->`);
  return re.test(text) ? text.replace(re, `<!-- ${name}:START -->\n${inner}\n<!-- ${name}:END -->`) : text;
}

function updateReadme() {
  const readmePath = join(ROOT, 'README.md');
  if (!existsSync(readmePath)) return;
  let text = readFileSync(readmePath, 'utf8');
  const counts = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, records.filter((r) => r.category === c).length]));
  const stats = `共 **${records.length}** 个技能，来自 **${sourcesDoc.sources.length}** 个 MIT 许可开源仓库：`
    + CATEGORY_ORDER.map((c) => `${CATEGORY_META[c].zh} ${counts[c]}`).join('、') + '。';
  text = replaceBlock(text, 'STATS', stats);
  const rows = [
    '| 来源 | 技能数 | 许可证 |',
    '| --- | ---: | --- |',
    ...sourcesDoc.sources.map((src) => `| [${src.repo}](https://github.com/${src.repo}) | ${src.items.length} | ${src.license} |`),
  ];
  text = replaceBlock(text, 'SOURCES', rows.join('\n'));
  writeFileSync(readmePath, text);
}

writeCatalog();
writeNotices();
updateReadme();
writeFileSync(SOURCES_FILE, `${JSON.stringify(sourcesDoc, null, 2)}\n`);

// ----- validation -----

const perSkill = records.map((r) => ({ name: r.name, ...countTree(join(SKILLS_OUT, r.category, r.name)) }));
const badFileCount = perSkill.filter((s) => s.files > 1000);
const badBytes = perSkill.filter((s) => s.bytes > 64 * 1024 * 1024);
const totalFiles = perSkill.reduce((n, s) => n + s.files, 0);
const totalBytes = perSkill.reduce((n, s) => n + s.bytes, 0);
if (badFileCount.length) throw new Error(`skill exceeds 1000 files: ${badFileCount.map((s) => s.name).join(', ')}`);
if (badBytes.length) throw new Error(`skill exceeds 64 MiB: ${badBytes.map((s) => s.name).join(', ')}`);
if (totalFiles > LIMIT_FILE_COUNT) throw new Error(`repository exceeds ${LIMIT_FILE_COUNT} files`);
if (totalBytes > LIMIT_TOTAL_BYTES) throw new Error(`repository exceeds ${LIMIT_TOTAL_BYTES} uncompressed bytes`);

const counts = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, records.filter((r) => r.category === c).length]));
console.log(`\nDone: ${records.length} skills from ${sourcesDoc.sources.length} sources`);
console.log(`categories: ${JSON.stringify(counts)}`);
console.log(`files: ~${totalFiles} | uncompressed: ${(totalBytes / 1024 / 1024).toFixed(2)} MiB (skill files only)`);
console.log(`skills and CATALOG.md / THIRD_PARTY_NOTICES.md / NOTICE.md regenerated${sourcesChanged || update ? '; sources.json commits updated' : ''}.`);
console.log(`Note: Skills Manager's archive limit is ${(LIMIT_REPO_ARCHIVE / 1024 / 1024).toFixed(0)} MiB zipped; keep the repository well below it.`);
void LIMIT_REPO_ARCHIVE;
