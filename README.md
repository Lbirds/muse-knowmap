# muse-knowmap

**把对话组织成一张地图：递进推进主线，分支拉出细节单独问。
回答由你自己的 Muse 给出，不需要任何 API Key。**

![version](https://img.shields.io/badge/version-0.5.0-3478f6?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)
![platform](https://img.shields.io/badge/platform-Muse%20Space-7c3aed?style=flat-square)

![muse-knowmap demo](docs/assets/demo.svg)

## 安装

不需要准备任何数据。把本仓库链接发给你的 Muse，说一句
「安装 muse-knowmap」，它会按
[skill/muse-knowmap/SKILL.md](skill/muse-knowmap/SKILL.md) 和
[docs/space-spec.md](docs/space-spec.md) 在你的账号里建一个「对话地图」
Space。谁安装，谁的 Muse 回答。

## 怎么用

直接在空间里用：

1. 在地图上新建窗口，打字写下问题。
2. **⬇ 递进**：主线往前走一步，子窗口继承主线上下文。
3. **⑂ 分支**：把没看懂的细节拉出来单独问，问完折叠收起，回到主线。
   分支不是替代思路。
4. 回到对话对你的 Muse 说「回答地图里的问题」，它捞取全部未回答
   窗口、逐个作答、把答案写回地图。

窗口可拖拽、缩放、折叠、删除，布局自动保存，数据只存在你自己的
Space 里。

## 它解决什么问题

线性对话里，追问和岔出去的细节全挤在一条时间线上：主线被打断，
细节问完又找不回主线。muse-knowmap 把它们摊成一张地图——主线是
递进链，细节是挂在旁边的分支，问完折叠，结构一眼可见。

## 许可证

MIT，见 [LICENSE](LICENSE)。画布形态受
[liangmianya/dsh-synapse](https://github.com/liangmianya/dsh-synapse)
（MIT）启发。
