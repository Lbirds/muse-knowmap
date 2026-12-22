# muse-knowmap

**A visual, non-linear conversation workspace for Muse — one self-contained HTML file.**

把对话窗口、连续追问和分支组织成一张可浏览、可拖拽、可缩放的对话地图。
地图是只读投影：原始对话仍是唯一事实来源，画布布局只存在浏览器本地。

![version](https://img.shields.io/badge/version-0.4.0-3478f6?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)
![platform](https://img.shields.io/badge/platform-web-7c3aed?style=flat-square)

> 改编说明：本项目复刻 [liangmianya/dsh-synapse](https://github.com/liangmianya/dsh-synapse)
> （MIT）的功能与交付结构，并适配 Muse。dsh-synapse 是 DeepSeek Harness 的原生插件，
> 实时投影 DSH session log；Muse 没有插件槽位，muse-knowmap 因此采用独立单文件快照形态，
> 数据源做成可插拔的 `DataProvider` 接口。替换对照见 [架构与边界](docs/architecture.md)。

[中文指南](docs/zh-CN/README.md) · [English guide](docs/en/README.md) ·
[Architecture](docs/architecture.md) · [数据接口 API](docs/api.md)

![muse-knowmap demo（虚构数据）](docs/assets/demo.svg)

## 快速上手

需要 Python 3 和 Node.js（仅构建时做 JS 语法检查，运行时零依赖）。

```bash
git clone https://github.com/higbird/muse-knowmap.git
cd muse-knowmap
python3 build.py            # 用虚构 demo 数据构建
open dist/index.html        # 或直接用浏览器打开这个文件
```

打开后默认进入 🗺️ **工作区**：点「＋ 新建对话」创建节点，每个节点可
**⬇递进**（主线往前走一步）/ **⑂分支**（把没看懂的细节拉出来单独问，问完折叠收起），编辑、拖拽、折叠、删除、
JSON 导入导出都在地图内完成，自动保存到浏览器 `localStorage`。
点顶栏 📚 切换到**历史归档**，浏览快照里的会话（demo 数据为虚构示例）。

## 用自己的数据

快照格式见 [docs/api.md](docs/api.md)，示例见
[examples/demo.json](examples/demo.json)。

```bash
# 自己的快照 JSON
python3 build.py --data path/to/snapshot.json --out dist/index.html

# 或从私有导出目录构建（chats.json + turns.jsonl + bodies.jsonl）
python3 build.py --from-export path/to/export --out dist/index.html
```

⚠️ **隐私红线**：构建产物 `dist/index.html` 内嵌了你嵌入的全部对话全文。
私有导出目录和带真实数据的构建产物**不要提交、不要公开分享**；
`.gitignore` 已默认排除它们，但推送前请再检查一遍 `git status`。

## 它解决什么问题

| 能力 | 说明 |
| --- | --- |
| 对话地图 | 各对话窗口、窗口内的连续追问与分支，放在同一张可操作的画布上 |
| turn 投影 | 每个 user 提问成一张卡，后续 assistant 回复折叠进该 turn |
| 保留真实关系 | 按消息的 `parent` / `reply_to` 还原分支，紫色虚线连接 |
| 带上下文提问 | 卡片「追问」/「分支」、选中文字、快捷短语，生成带上下文的提问草稿，复制回对话继续 |
| 地图内回答 | 可选配置任意 OpenAI-compatible LLM API（Key 只存浏览器 localStorage） |
| 可插拔数据源 | `DataProvider` 接口，换数据源不改画布代码，见 [docs/api.md](docs/api.md) |
| 只读投影 | 地图不修改任何对话；布局、折叠、短语只存在浏览器本地 |

## 边界

- 快照是构建时刻的导出，新消息需要重新构建；无实时流
  （`subscribe()` 接口已预留，快照版为 no-op）。
- 地图内不能直接向 Muse 发送消息：写回操作降级为「生成带上下文的
  prompt 文本，由用户复制」。可选的地图内回答来自你自己配置的 LLM API，
  不是 Muse 本人。
- API Key 只存在浏览器 `localStorage`，页面会直接向你配置的 API 地址发请求；
  只在你信任的设备和浏览器里填写。

## 开发

```bash
python3 build.py                 # 构建 demo -> dist/index.html
python3 -m unittest discover -s tests
```

源码结构（`src/`）：

```text
src/
├── config.js               # 全局配置
├── api/provider.js         # DataProvider 注册表：Synapse.API
├── store.js                # localStorage 本地状态
├── prompt.js               # 提问 prompt 构造器
├── projection/project.js   # 投影引擎：messages -> turns
├── providers/snapshot.js   # SnapshotProvider（默认数据源）
├── canvas/                 # 画布：markdown/viewport/layout/cards/branches/workspace/llm/app
├── styles.css
└── template.html
```

## 许可证

MIT，见 [LICENSE](LICENSE)。原项目
[dsh-synapse](https://github.com/liangmianya/dsh-synapse) 同为 MIT。
