# 架构与边界（v0.4）

## 分层

muse-knowmap 复刻 dsh-synapse 的"投影内核与画布解耦"设计，
两者唯一的契约是数据形状 + `DataProvider` 接口：

```text
┌─────────────┐     DataProvider      ┌──────────────┐
│ 数据源       │ ───────────────────▶ │ 画布          │
│ providers/   │  listWorkspaces()    │ canvas/       │
│ snapshot.js  │  listThreads()       │ viewport.js   │
│ (默认)       │  getThread()         │ layout.js     │
└─────────────┘  subscribe()         │ cards.js      │
       ▲         写回(降级为复制)      │ branches.js   │
       │                             │ app.js        │
┌─────────────┐                      └──────────────┘
│ 投影引擎     │
│ projection/  │  messages -> turns（一问一卡、回复折叠、分支还原）
│ project.js   │
└─────────────┘
       ▲
┌─────────────┐
│ 配置/本地状态 │
│ config.js / store.js / prompt.js │
└─────────────┘
```

- **数据源只负责"给数据"**：`src/api/provider.js` 定义契约与注册表
  （`Synapse.API.registerProvider / setProvider / getProvider`）；
  换数据源不改画布代码。接口文档见 [docs/api.md](api.md)。
- **投影引擎只负责"切 turn"**：每个 user 提问开始一张卡，
  其后 assistant 回复折叠进该 turn（最后一条为终答展示）；
  turn 内任一消息的 `parent` / `reply_to` 指向非直接前驱 turn 时记为分支；
  `store.branchAnchors` 中的手动锚点优先于自动推导。
- **画布只负责"画与交互"**：平移/缩放、拖拽、分支 lane、防重叠、
  折叠子树、详情、起草——全部只读 provider，不碰数据源实现。

## 数据来源

构建时嵌入一份快照 JSON（格式见 [docs/api.md](api.md)，
示例见 `examples/demo.json`）。快照只包含公开的 user / assistant 消息；
后台报告、内部状态类消息不进入地图。私有导出目录可用
`build.py --from-export` 在本地构建，但不要提交到仓库：产物内嵌
快照里的全部对话全文。`.gitignore` 的排除范围有限（`dist/`、命名的
导出文件、`private/`、`export/`、`*.local.json`），任意命名的快照与
自定义 `--out` 路径不被排除，推送前必须检查 `git status`。

`build.py` 生成快照 JSON（`version: 4`），内嵌进单文件 HTML；
也可经 `config.dataSourceOptions.dataUrl` 指向外部快照文件。

## 渲染与存储

- 总览：工作区 lane（📌置顶 / 📰日报 / 🧩插件窗口 / 💬对话），
  会话卡网格；检测到父窗口的分支会话横向偏移（`branchOffsetX: 365`）。
- 会话：纵向 turn 时间线；分支 turn 缩进一个 lane，紫色虚线连回锚点 turn。
- 卡片 8000 字截断（`cardCharLimit`，截断标记 `——…（详情查看全文）`），
  详情面板展示全文；卡片内 Markdown（含表格）渲染带缓存。
- 拖拽位置、折叠状态、归档、快捷短语、分支锚点 → 浏览器 `localStorage`
  （版本化键，失效只影响视觉偏好，不阻断加载）。
- 左下角状态行为诊断行：正常显示"已加载 N 个窗口…"，
  脚本异常显示"加载出错：…"。

## 与 dsh-synapse 的替换对照

| dsh-synapse | muse-knowmap v0.2 |
| --- | --- |
| `cordis.patch.yml` 插件注册 | `src/config.js`（`dataSource` / `cardCharLimit` / `branchOffsetX` / 快捷短语…） |
| host 读 `session/created`、`snapshotEvents()` | 快照 JSON + `build.py` 构建时嵌入 |
| `WorkspaceStore`（`workspaces.json`） | 快照 JSON（只读）+ `src/store.js`（localStorage 存布局/折叠/归档/短语/锚点） |
| `client.js` 桥接（iframe + postMessage） | 删除；独立单文件页面，打开即用 |
| 双向同步当前会话 | 降级：复制带上下文的提问回对话（`prompt.js`，如实标注） |
| 地图内直接发消息 / 分支 / 建会话 | 降级：起草卡生成 prompt 文本，用户复制发送 |
| 流式回复实时镜像 | `subscribe()` 接口保留，快照版为 no-op（如实标注） |
| 工具调用按 `callId` 折叠 | 数据无工具调用；接口位保留 |
| 快捷追问短语 / 选中追问 / 空画布起草 / 详情 / 定位 / 归档 / 折叠子树 / 分支锚点 | 逐项复刻 |

## 限制与未来工作

- 快照形态：数据更新需要重新导出 + 重新构建（对 Muse 说"更新对话地图"）。
- 写回（发消息/分支/建会话/打开会话）在快照版全部降级为复制；
  若未来有可写的 Muse 会话接口，只需实现一个新的 `DataProvider` 并注册，
  画布与投影代码不用动。
- `subscribe()` 已预留实时更新位；快照版无实时流。

## v0.3 新增：工作区画布

- `canvas/workspace.js`：独立工作区，与"历史归档"视图拆分，默认视图。
- 节点模型：`{ id, title, question, answer, x, y, parentId, kind }`，
  kind ∈ root（对话）/ branch（分支）/ followup（递进）；数据存浏览器
  localStorage（`muse-synapse.workspace.v1`），坐标直接写节点。
- 全部结构操作在地图内完成：新建、⑂分支（横向 +365，紫色虚线连回父节点，
  对标原项目）、⬇递进（纵向下排，实线）、标题/提问/回答原地编辑（自动保存）、
  拖拽整理、▼/▶ 折叠子树、删除（子节点上移）、导出/导入 JSON。
- 拿回答的桥接：节点内"复制提问" → 对话里问 Muse → 答案粘贴回节点。
  静态文件无通道直接调用 Muse，这是物理边界，不是未实现的功能。
- 健壮性：连线绘制拆分为 `drawConnectors`（只画）/ `renderConnectors`
  （清空+画）；清空统一用 `innerHTML=''`，避开 `firstChild` 循环的坑。

## v0.5：回答由用户自己的 Muse 给出（删除 API 回答）

- v0.4 的地图内 LLM API 回答已删除：本项目不需要任何 API Key。
- 完整形态是装进用户自己 Muse 账号的 Space，规格见
  [space-spec.md](space-spec.md)：问题提交进 Space 数据库，
  用户的 Muse 用 `list_unanswered` 捞取、`mark_answering` 标记、
  `save_answer` 写回。谁安装，谁的 Muse 回答。
- 安装入口是 skill：[skill/muse-knowmap/SKILL.md](../skill/muse-knowmap/SKILL.md)，
  用户把仓库链接发给自己的 Muse 说「安装 muse-knowmap」即可。
- 静态单文件版保留为演示/只读形态：复制提问（带祖先链上下文）去对话里
  问自己的 Muse，答案粘贴回节点。
