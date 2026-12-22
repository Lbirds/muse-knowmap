# muse-knowmap Space 规格（回答由用户自己的 Muse 给出）

这是 muse-knowmap 的完整形态：一个装在用户自己 Muse 账号里的 Space
（全栈 web 应用，带后端存储）。**回答不需要任何 API Key**——问题提交进
Space 的数据库，用户自己的 Muse 捞取未回答节点、作答、写回答案。
谁安装，谁的 Muse 回答。

## 核心语义（不可改）

- **⬇ 递进（progress）**：主线往前走一步。子节点继承主线上下文，
  回答推进主线，不另起话题。
- **⑂ 分支（branch）**：把没看懂的细节/概念拉出来单独问。只锚定那一个点，
  不展开主线；问完折叠收起，回到主线。分支不是「替代思路」。

## 数据模型

两张表：`maps`（对话地图）和 `nodes`（节点）。

节点字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | integer | 主键 |
| `mapId` | integer | 所属地图 |
| `parentId` | integer \| null | 父节点，根节点为 null |
| `relationType` | `root` \| `branch` \| `progress` | 与父节点的关系 |
| `title` | string ≤160 | 节点标题 |
| `question` | string ≤20000 | 提问 |
| `answer` | string \| null ≤100000 | Muse 写回的回答 |
| `status` | `draft` \| `pending` \| `answering` \| `answered` | 回答状态机 |
| `messages` | `[{role: user\|assistant, content}]` | 节点内多轮消息（可选） |
| `x`, `y` | number | 画布坐标 |
| `collapsed` | boolean | 是否折叠（分支问完收起） |
| `createdAt`, `updatedAt` | string | 时间戳 |

状态机：`draft`（编辑中）→ 提交后 `pending`（等 Muse 回答）→ Muse
开始作答时 `answering` → 写回答案后 `answered`。

## 后端动作（actions）

Space 必须发布以下动作，名称与参数保持一致，Muse 靠它们回答问题：

| 动作 | 参数 | 说明 |
| --- | --- | --- |
| `listmaps` / `createmap` / `updatemap` / `deletemap` | `title?` | 地图增删改查 |
| `listnodes` | `mapId` | 列出地图全部节点 |
| `createnode` | `mapId, parentId?, relationType?, title?, x, y` | 建节点 |
| `updatenode` / `deletenode` | `nodeId, ...` | 改/删节点 |
| `submitquestion` | `nodeId, question` | 用户提交提问，节点转 `pending` |
| `createansweredchild` | `mapId, parentId, relationType(branch\|progress), question` | 一步建递进/分支子节点并提交提问 |
| `list_unanswered` | — | Muse 用：列出全部 `pending` 节点（含祖先链上下文） |
| `mark_answering` | `nodeId` | Muse 用：标记开始作答，避免重复回答 |
| `save_answer` | `nodeId, answer` | Muse 用：写回答案，节点转 `answered` |
| `arrangemap` | `mapId` | 自动整理布局 |

## Muse 回答协议（输入即答）

`submitquestion` / `createansweredchild` 在节点转 `pending` 后，立即用
空间后端的 agent 任务能力（`ctx.agent.spawnTask` 或等价机制）派用户
自己的 Muse 作答，不需要用户回对话喊话。派发任务拿到问题与祖先链
上下文，按节点关系作答：

- `progress`：沿主线往前走一步，承接祖先链，不重复已讲内容。
- `branch`：只解释被拉出来的那个细节，不展开主线，答完提示可折叠。
- `root`：直接回答问题本身。

答案用 Markdown，简洁、结构化，完成后经 `save_answer` 写回节点、
转 `answered`；前端轮询节点状态自动显示。派发失败时节点留在
`pending`，前端提供「让 Muse 回答」重试按钮重新派发；
`list_unanswered` / `mark_answering` / `save_answer` 保留作兜底，
用户在对话里说「回答地图里的问题」时 Muse 也可手动走一遍。

## 前端行为

界面参考 liangmianya/dsh-synapse（MIT）的同款体验，配色柔和
（低饱和、网格淡、文字不用纯白）：

- 左侧栏：地图列表（待答徽标、窗口数）、新建地图/新建窗口、
  底部「设置」「快捷键 ?」纯文字入口；侧栏可收缩/展开并记住状态
  （手机默认收起）。
- 画布右上「全工作区/聚焦会话」切换 + ···菜单（自动整理、快捷键
  帮助）；聚焦只显示选中节点链及其派生分支，切换保持镜头与位置。
- 左下选择阅读/平移工具切换；右下定位、缩小、百分比菜单
  （恢复 100%/适配当前范围/适配选中卡片）、放大。
- 节点卡片：标题、提问/回答预览、状态徽标、关系连线（递进实线、
  分支紫色虚线）；标题行有明显「删除」键（确认后连子节点一起删）；
  卡片右侧 −/+ 折叠/展开全部子节点，保留子节点原折叠状态。
- 单击卡片开右侧详情面板：完整问答、快捷追问词（可编辑）、
  递进/分支追问、编辑删除；选中回答文字可直接带入新追问。
- 手势与快捷键：滚轮平移、Shift+滚轮横向、Ctrl/⌘+滚轮缩放
  （20%–400%）、捏合缩放、拖标题移动卡片、Space/中键平移；
  V/H、+/−/0、Shift+1/2、F、?、Esc、Ctrl/⌘+Enter 发送。
- 设置：主题（跟随系统/浅色/深色/浅绿/浅粉/浅蓝）、阅读字号、
  滚轮行为与速度、发送方式、快捷追问词管理；本机保存，
  恢复默认不丢数据/位置/折叠。
- 提交提问后 Muse 立即作答，前端轮询节点状态，答案出现即显示。
- 不出现任何 API Key、模型选择、外部 LLM 配置入口——回答只来自
  用户自己的 Muse。

## 隐私

- 地图数据只存在用户自己的 Space 后端，不外发。
