# muse-knowmap Space 规格（回答由用户自己的 Muse 给出）

这是 muse-knowmap 的完整形态：一个装在用户自己 Muse 账号里的 Space
（全栈 web 应用，带后端存储）。**回答不需要任何 API Key**——问题提交进
Space 的数据库，用户自己的 Muse 捞取未回答节点、作答、写回答案。
谁安装，谁的 Muse 回答。

静态单文件版（`build.py` 产物）是同一画布的只读/演示形态：没有后端，
回答靠「复制提问 → 去对话里问自己的 Muse → 粘贴回节点」。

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
| `importworkspace` | `mapId, nodes[]` | 导入静态版导出的工作区 JSON |

## Muse 回答协议

用户的 Muse 在以下时机检查并回答：用户在对话里说「回答地图里的问题」，
或 Space 通知有新问题时。流程固定：

1. 调 `list_unanswered`，拿到全部 `pending` 节点及祖先链上下文。
2. 逐个调 `mark_answering`。
3. 按节点关系作答：
   - `progress`：沿主线往前走一步，承接祖先链，不重复已讲内容。
   - `branch`：只解释被拉出来的那个细节，不展开主线，答完提示可折叠。
   - `root`：直接回答问题本身。
4. 调 `save_answer` 写回。答案用 Markdown，简洁、结构化。
5. 全部答完后在对话里告诉用户答了几条、分别在哪个节点。

## 前端行为

- 画布：可拖拽、滚轮缩放、拖空白平移；节点卡片显示标题、提问、回答、
  状态徽标（待回答/回答中/已回答）。
- 每节点三个操作：**⬇ 递进**、**⑂ 分支**、编辑/删除；分支可折叠收起。
- 提交提问后节点进入 `pending`，前端轮询或刷新后显示 Muse 写回的答案。
- 不出现任何 API Key、模型选择、外部 LLM 配置入口——回答只来自
  用户自己的 Muse。

## 隐私

- 地图数据只存在用户自己的 Space 后端，不外发。
- 静态版用私有数据构建时，产物内嵌快照里的全部对话全文，不要提交、
  不要公开分享；`.gitignore` 排除范围有限，任意命名的快照与自定义
  `--out` 路径不被排除（见 README 隐私红线）。
