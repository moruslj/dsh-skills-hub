# DSH Skills Hub · 开源技能仓库

> 面向 **DeepSeek Harness（DSH）** Skills Manager 的精选开源 Agent Skills 聚合仓库。
> 把散落在 GitHub 多个优质仓库里的技能集中到一个仓库，按分类整理、可中文搜索、一键安装。

![skills](https://img.shields.io/badge/skills-131-2563eb)
![sources](https://img.shields.io/badge/upstreams-9-0f766e)
![license](https://img.shields.io/badge/license-MIT%20%2B%20MIT-16a34a)

## 这是什么

GitHub 上的开源 Agent Skills 很多，但分散在不同作者、不同仓库里，下载、挑拣、更新都很麻烦。
这个仓库把其中 9 个 MIT 许可仓库的高质量技能汇总到了一起（共 131 个），并做了三件事：

- **按分类整理**：工程开发、营销增长、效率写作、设计文案、安全审计；
- **中文可搜索**：每个技能的 `description` 开头加入中文关键词，原英文描述完整保留，DSH 技能面板里直接搜中文就能命中；
- **完整保留来源**：每个技能目录带 `NOTICE.md`（上游链接、commit、许可证全文），根目录有 `THIRD_PARTY_NOTICES.md` 与 `licenses/`。

## 怎么用

1. 打开 DSH → **技能**（或 设置 → 技能）→ **发现**；
2. 点 **添加仓库**，粘贴本仓库地址：

   ```text
   https://github.com/moruslj/dsh-skills-hub
   ```

3. 等待扫描完成，在「仓库技能」搜索框里搜索中文关键词或英文技能名；
4. 点技能右侧查看详情、预览 `SKILL.md`，选择安装到全局（`~/.dsh/skills`）或当前项目（`.dsh/skills`）；
5. 安装后在「全局技能 / 项目技能」确认开关已启用，之后直接在对话里描述任务即可，agent 会根据 `description` 自动选用；也可以直接说「用 xxx 技能」。

> 仓库体积约 15 MB（压缩后更小），在 Skills Manager 的 32 MiB 归档上限之内，安装、更新、回退都支持。

## 收录统计

<!-- STATS:START -->
共 **131** 个技能，来自 **9** 个 MIT 许可开源仓库：工程开发 67、营销增长 53、效率写作 8、设计文案 2、安全审计 1。
<!-- STATS:END -->

| 分类 | 数量 | 能做什么 | 示例技能 |
| --- | ---: | --- | --- |
| 工程开发 | 67 | 写代码、代码审查、调试排错、架构设计、Git 与交付 | `brainstorming`、`systematic-debugging`、`test-driven-development`、`code-review`、`tdd`、`improve-codebase-architecture` |
| 营销增长 | 53 | 营销计划、文案、SEO、广告、转化、公关、定价 | `marketing-plan`、`copywriting`、`seo-audit`、`social`、`public-relations`、`pricing` |
| 效率写作 | 8 | 需求梳理、教学、交接、去 AI 味写作 | `humanizer`、`handoff`、`grill-me`、`teach`、`writing-for-agents` |
| 设计文案 | 2 | 网页视觉设计、界面文案 | `hallmark`、`taste-copywriting` |
| 安全审计 | 1 | 代码 / API / CLI 安全审计 | `security-audit` |

完整清单、中文关键词和上游链接见 **[CATALOG.md](CATALOG.md)**。

## 上游来源

<!-- SOURCES:START -->
| 来源 | 技能数 | 许可证 |
| --- | ---: | --- |
| [obra/superpowers](https://github.com/obra/superpowers) | 15 | MIT |
| [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | 25 | MIT |
| [mattpocock/skills](https://github.com/mattpocock/skills) | 27 | MIT |
| [coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills) | 53 | MIT |
| [Nutlope/hallmark](https://github.com/Nutlope/hallmark) | 1 | MIT |
| [blader/humanizer](https://github.com/blader/humanizer) | 1 | MIT |
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | 7 | MIT |
| [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) | 1 | MIT |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | 1 | MIT |
<!-- SOURCES:END -->

每个来源锁定的 commit 见 [sources.json](sources.json)，完整许可证文本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

**没有收录但值得一看的仓库**：

- [anthropics/skills](https://github.com/anthropics/skills)（未声明标准开源许可证，因此未复制文件）
- [MichengAI/michengai-skills](https://github.com/MichengAI/michengai-skills)（未声明许可证；可在技能面板「发现」里直接搜索或单独添加其仓库）
- [tt-a1i/archify](https://github.com/tt-a1i/archify)（技能目录体积过大，超出归档上限，未收录）

## 仓库结构

```text
dsh-skills-hub/
├─ README.md                 # 本文件
├─ CATALOG.md                # 全部 131 个技能的中文目录（由脚本生成）
├─ THIRD_PARTY_NOTICES.md    # 第三方来源、许可证与修改说明（由脚本生成）
├─ LICENSE                   # 本仓库整理部分（README、目录、脚本）的 MIT 许可
├─ sources.json              # 来源仓库、锁定 commit、收录路径、分类
├─ zh.json                   # 技能名 → 中文关键词
├─ licenses/                 # 各上游仓库的许可证全文
├─ skills/<分类>/<技能名>/    # 技能文件，SKILL.md + 原技能的全部资源 + NOTICE.md
└─ scripts/refresh.mjs       # 同步上游并重建目录的脚本
```

## 更新与维护

技能来自上游开源仓库，本仓库按 commit 锁定收录版本。如需同步上游最新内容：

```bash
# 复现 sources.json 中锁定的版本
node scripts/refresh.mjs

# 拉取每个上游 ref 的最新提交、更新 sources.json，并重建技能与目录
node scripts/refresh.mjs --update
```

需要 Node.js 18+ 与 git。脚本只通过 git 拉取被选中的技能目录（稀疏检出），不会下载整个大仓库；并会重新校验技能名唯一性、文件数、体积上限、中文关键词等。更新完成后提交并推送即可。

仓库自带 GitHub Actions（`.github/workflows/refresh.yml`）：每周一自动运行 `--update`，有变化时自动提交；也可以在 Actions 页面手动触发。不需要时可直接删除该 workflow。

## 修改与收录规则

为了适配中文检索与合规，本仓库对上游内容仅做以下改动：

1. 在 `SKILL.md` 的 `description` 开头加入 `中文关键词：…`，原英文描述保留在后；
2. 为每个技能目录新增 `NOTICE.md`（来源、commit、许可证全文）；
3. 不修改技能正文、脚本与资源文件。

收录规则：

- 仅收录上游采用 MIT 等宽松开源许可证的技能；
- 同一仓库内技能名必须唯一，避免安装时冲突；
- 技能目录体积与文件数不超过 Skills Manager 的安装限制。

## 许可与致谢

- 本仓库的**整理工作**（README、CATALOG、sources/zh 配置、scripts）采用 MIT 许可证，见 [LICENSE](LICENSE)。
- 所有**技能内容**版权归各上游作者所有，均以 MIT 许可证收录；许可证全文随每个技能目录的 `NOTICE.md` 与根目录 `licenses/` 分发。感谢所有上游作者的开源贡献。
- 中文关键词由本仓库维护者添加，仅用于检索；技能语义请以上游英文原文为准。

## 安全提示

技能本质上是写给 AI 的指令，部分技能还可能引用脚本、外部工具或 API Key（例如浏览器 MCP、Python 包）。安装前请先查看技能详情里的 `SKILL.md` 与目录内文件，只启用你信任的来源与技能。本仓库只做整理与转存，不对第三方技能的行为与效果作担保。
