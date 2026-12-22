---
name: muse-knowmap
description: Install the muse-knowmap conversation map as a Space in the user's own Muse account, where the user's own Muse answers questions — no API key needed. Use when the user asks to install muse-knowmap / 对话地图, or to answer pending questions in their conversation map.
---

# muse-knowmap：对话地图（自己的 Muse 回答，无需 API）

## 安装

用户说「安装 muse-knowmap / 对话地图」时：

1. 读仓库的 `docs/space-spec.md`，那是完整规格：数据模型、动作集、
   回答协议、递进/分支语义。规格里的语义和动作名不可改。
2. 在用户账号里建一个全栈 Space，名字「对话地图」，按规格实现：
   maps/nodes 两张表、全部 actions、画布前端。
3. 建好后自检一遍再交付：
   - 新建地图和根节点，提交一个问题，节点应进入 `pending`；
   - 你自己走一遍回答协议（`list_unanswered` → `mark_answering` →
     `save_answer`），答案应出现在节点上，状态转 `answered`；
   - 递进和分支各建一个子节点，连线与折叠正常。
4. 告诉用户：以后在地图里提问，回来对你说「回答地图里的问题」，
   你就会捞取未回答节点并写回。不需要配置任何 API Key。

不要把静态单文件版当成交付物——它只是演示/只读形态，没有后端，
Muse 无法往里写答案。用户只要静态版时才用 `build.py` 构建。

## 回答地图里的问题

用户说「回答地图里的问题」（或 Space 通知有新问题）时，按
`docs/space-spec.md` 的回答协议执行：`list_unanswered` →
逐个 `mark_answering` → 按 relationType 作答（progress 沿主线推进、
branch 只讲被拉出来的细节、root 直接答）→ `save_answer` 写回 →
汇报答了几条。

## 语义红线

- 递进 = 主线往前走一步；分支 = 把没看懂的细节拉出来单独问，
  问完折叠回到主线。分支不是替代思路。
- 回答只来自用户自己的 Muse。不要加 API Key、外部模型、
  OpenAI-compatible 之类的配置入口。
- 地图数据不出用户自己的 Space；私有对话构建的静态 HTML 不公开分享。
