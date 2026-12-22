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
   maps/nodes 两张表、全部 actions、规格「前端行为」一节的全部界面
   功能（侧栏可收缩、聚焦、详情面板、选字追问、快捷键、设置、
   卡片删除键、柔和配色）。
3. 建好后自检一遍再交付：
   - 新建地图和根节点，提交一个问题，Muse 应被自动派发作答，
     答案自动出现在节点上，状态转 `answered`（输入即答，
     不靠用户回对话喊话）；
   - 递进和分支各建一个子节点，连线与折叠正常。
4. 告诉用户：以后在地图里提问即答，答案自动写回。
   不需要配置任何 API Key。

## 回答地图里的问题（兜底）

正常情况下提交即答。派发失败或用户说「回答地图里的问题」时，按
`docs/space-spec.md` 的回答协议执行：`list_unanswered` →
逐个 `mark_answering` → 按 relationType 作答（progress 沿主线推进、
branch 只讲被拉出来的细节、root 直接答）→ `save_answer` 写回 →
汇报答了几条。

## 语义红线

- 递进 = 主线往前走一步；分支 = 把没看懂的细节拉出来单独问，
  问完折叠回到主线。分支不是替代思路。
- 回答只来自用户自己的 Muse。不要加 API Key、外部模型、
  OpenAI-compatible 之类的配置入口。
- 地图数据不出用户自己的 Space。
