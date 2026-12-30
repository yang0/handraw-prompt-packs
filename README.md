# Handraw Official Prompt Packs Market（手绘风官方扩展提示词库市场）

这是 [手绘风客户端（handraw-client）](https://github.com/yang0/handraw-client) 的**官方扩展提示词库市场仓库**。
市场采用通用、可扩展的 **Format 1 标准接口**，欢迎社区开发者和创作者提交 PR，任何符合标准接口规范的开源提示词库、图文案例库与结构化模板包均可被收录，用户在桌面端按需选装、仅缓存在本机。

## 市场订阅地址（AtomGit + GitHub，辅以 jsDelivr CDN）

| 镜像 | 仓库主页 | 市场订阅索引 (`index.json`) |
| --- | --- | --- |
| **AtomGit 国内镜像（默认优先）** | https://atomgit.com/yang0/handraw-prompt-packs | `https://api.atomgit.com/api/v5/repos/yang0/handraw-prompt-packs/raw/index.json?ref=main` |
| **GitHub 官方原仓（自动回退）** | https://github.com/yang0/handraw-prompt-packs | `https://raw.githubusercontent.com/yang0/handraw-prompt-packs/main/index.json` |

仓内 3 份 JSON 提示词包额外提供 `jsDelivr` CDN 镜像（`https://cdn.jsdelivr.net/gh/yang0/handraw-prompt-packs@main/packs/<id>.json`）。历史 Gitee 镜像不再作为默认优先源（`awesome-gpt-image-2.json` 在 Gitee 返回 `HTTP 451`）。

## 当前收录提示词库

| ID | 名称 | 内容规模 | 协议 | 上游仓库 |
| --- | --- | --- | --- | --- |
| `awesome-gpt-image-2` | GPT Image 2 提示词与案例库 | 546 案例 · 22 模板 | MIT | [freestylefly/awesome-gpt-image-2](https://github.com/freestylefly/awesome-gpt-image-2) |
| `shuixian-prompts` | 水仙的 AI 提示词库（直连上游，不转存数据） | 5,785 条中文提示词 · 11 大类 / 79 个细分主题（已过滤成人向） | 非商用署名 | [BaYue-SYJ/shuixian-prompts](https://github.com/BaYue-SYJ/shuixian-prompts) |
| `prompt-gallery` | Prompt Gallery 提示词档案（直连上游，不转存数据） | 27,035 条（精选原库 7,563 + OpenNana 19,472） | 非商用署名 | [lukaizj/prompt-gallery](https://github.com/lukaizj/prompt-gallery) |
| `motion-prompt-zh` | Motion Prompt 中文动效与视觉提示词库 | 264 条中文提示词 · 11 专题（含 24 张画风预览图） | MIT | [paipiange2/motion-prompt-zh](https://github.com/paipiange2/motion-prompt-zh) |
| `ai-visual-prompt-cookbook` | AI Visual Prompt Cookbook 视觉风格模板库 | 359 套风格模板 · 6 大类（附中文摘要，预览图仅直连上游作视觉参考） | CC-BY-4.0（提示词，署名 @VigoCreativeAI）/ MIT（代码文档） | [VigoZhao/AI-Visual-Prompt-Cookbook](https://github.com/VigoZhao/AI-Visual-Prompt-Cookbook) |

> **许可说明**：本仓库根目录 [LICENSE](LICENSE)（MIT）**仅覆盖索引元数据结构与同步/校验脚本**；每个提示词包及上游仓库各自保留其声明协议（MIT / CC BY 4.0 / 非商用署名等）。使用 `shuixian-prompts`、`prompt-gallery` 时请遵循其上游非商用署名条款；`ai-visual-prompt-cookbook` 提示词内容遵循 CC BY 4.0（请署名 [@VigoCreativeAI](https://x.com/VigoCreativeAI)），预览图仅作视觉参考直连上游，不在本仓转存。

## 本地生成与校验

```bash
# 从上游同步 awesome-gpt-image-2 清单（精简输出 < 1 MB）
node scripts/sync-awesome-gpt-image-2.mjs

# 从上游同步 motion-prompt-zh 清单（精简中文输出 ~359 KB）
node scripts/sync-motion-prompt-zh.mjs

# 从上游同步 ai-visual-prompt-cookbook 清单（359 套 CC-BY-4.0 风格模板，~753 KB）
node scripts/sync-ai-visual-prompt-cookbook.mjs

# 校验 index.json 与所有 packs/*.json（加 --check-remote 以 GET 方式逐镜像检查）
node scripts/validate.mjs
node scripts/validate.mjs --check-remote
```
