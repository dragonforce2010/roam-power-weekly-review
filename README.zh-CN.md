# Roam Power Weekly Review 每周回顾

**这周我到底做了什么？一屏看完：做完的、没做完的、新页面、热门话题。点一下就生成带链接的回顾页。**

![Roam Power Weekly Review](https://raw.githubusercontent.com/dragonforce2010/roam-power-weekly-review/main/docs/media/market.gif)

- 📊 **这一周已经替你整理好了。** 你只管回想。
- 📝 **一键生成回顾页，** 链接到原来的块，带上你自己的反思问题。
- 🤖 **想听听 AI 怎么看？** 一键复制成提示词，私密块已遮住。

▶ **[在 YouTube 看演示](https://youtu.be/IozYa3hWZho)** · [50 秒看完 10 个 Roam Power 插件](https://youtu.be/i9vgICCSAX0)

[English](https://github.com/dragonforce2010/roam-power-weekly-review/blob/main/README.md)

## 细节

- **你总在跳过的周回顾，几秒完成。** 新块数、字数、写日记天数、完成与新建任务、7 天柱状图。
- **数据可信。** 块里写明的完成日期优先（`completed:: [[日期]]`、`✅ [[日期]]`），否则按最后编辑时间并在界面注明；周边界按本地时区午夜计算。
- **回顾页与原文相连。** 生成 `Weekly Review/2026-W49`，用块引用（不是复制）、统计和反思问题；已有回顾页永远不会被改写。
- **无需密钥的 AI。** 把一周复制成提示词交给任意 AI，或让 Roam AI / MCP agent 调用 `get_weekly_review`（每次最多 31 天）——私密块会脱敏。

## 安装

1. 在 Roam 左侧栏打开 **Roam Depot**。
2. 搜索 **Roam Power Weekly Review**，点击 **Install**。
3. 设置位于 **Settings → Roam Power Weekly Review**。

## 使用

1. 运行 **Weekly Review: Open** 查看本周；用 ◀ ▶ 切换周。
2. 点 **创建回顾页**，然后回答反思问题。

![Roam Power Weekly Review](https://raw.githubusercontent.com/dragonforce2010/roam-power-weekly-review/main/docs/media/hero.png)

## 命令

- Weekly Review: Open
- Weekly Review: Create this week's review page
- Weekly Review: Copy this week as an AI prompt

## 设置

- 每周开始于周一（ISO 标题）或周日
- 回顾页标题前缀
- 反思问题
- 高亮标签
- AI 提示词中的脱敏标签
- 界面语言

## 隐私与数据

带 `#private` 或 `#confidential`（标签可改）的块在 AI 提示词和 AI 工具中会脱敏：正文、页面标题和只在其中出现的话题都不显示。它们的子块，以及用 `Tags:: #private` 这类属性标记的整个页面，同样处理。只读查询；只有在你创建回顾页时才写入 graph。不联网。

## 已知限制

- Roam 不记录 TODO 何时变成 DONE；没有写明日期时，“本周完成”按最后编辑时间估算。
- 在多人共享的 graph 中，统计和列表包含所有人的活动，不只是你自己的。

## 质量

使用 Roam 自带的 React 与 Blueprint（不打包 UI 框架），提供 English 与简体中文界面，适配明暗主题。禁用后它添加的一切都会被移除。经过单元测试与真实 Roam graph 中的端到端测试。

## 许可

MIT © 2026 Michael Zhang (dragonforce2010)
