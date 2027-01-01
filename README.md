# Roam Power Weekly Review

**What did I actually do this week? See it on one screen: done, still open, new pages, hot topics. One click turns it into a linked review page.**

![Roam Power Weekly Review](https://raw.githubusercontent.com/dragonforce2010/roam-power-weekly-review/main/docs/media/market.gif)

- 📊 **Your week, already collected.** You only have to think about it.
- 📝 **A review page in one click,** linked to the real blocks and with your own prompts.
- 🤖 **Want a second opinion?** Copy the week as an AI prompt, private blocks redacted.

▶ **[Watch the demo on YouTube](https://youtu.be/IozYa3hWZho)** · [All 10 Roam Power plugins in 50 seconds](https://youtu.be/i9vgICCSAX0)

[简体中文说明](https://github.com/dragonforce2010/roam-power-weekly-review/blob/main/README.zh-CN.md)

## The details

- **The review you keep skipping, in seconds.** Blocks written, words, journaled days, tasks done and created, a 7-day chart.
- **Honest data.** Completion dates written in a block win (`completed:: [[date]]`, `✅ [[date]]`); otherwise the last edit is used, and the dashboard says so. Local-midnight week boundaries.
- **A review page that stays linked.** `Weekly Review/2026-W49` with block references (not copies), stats and your reflection prompts. It never overwrites an existing review.
- **AI without keys.** Copy the week as a prompt for any AI, or let Roam AI / MCP agents call `get_weekly_review` (up to 31 days per call) — private blocks redacted.

## Install

1. In Roam, open **Roam Depot** from the left sidebar.
2. Search for **Roam Power Weekly Review** and click **Install**.
3. Settings live under **Settings → Roam Power Weekly Review**.

## Using it

1. Run **Weekly Review: Open** to see this week; ◀ ▶ to move between weeks.
2. Click **Create review page**, then answer the reflection prompts.

![Roam Power Weekly Review](https://raw.githubusercontent.com/dragonforce2010/roam-power-weekly-review/main/docs/media/hero.png)

## Commands

- Weekly Review: Open
- Weekly Review: Create this week's review page
- Weekly Review: Copy this week as an AI prompt

## Settings

- Week starts on Monday (ISO titles) or Sunday
- Review page title prefix
- Reflection prompts
- Highlight tag
- Redaction tags for the AI prompt
- Language

## Privacy and data

Blocks tagged `#private` or `#confidential` (your choice of tags) are redacted in the AI prompt and the AI tool: text, page title and the topics only they mention. That covers the blocks below them and every block of a page tagged through an attribute such as `Tags:: #private`. Read-only queries; the graph is only written when you create a review page. No network access.

## Known limitations

- Roam does not record when a TODO became DONE; without a written date, “done this week” uses the last edit.
- In a graph shared with others, the numbers and lists cover everyone's activity, not only yours.

## Quality

Built with Roam's own React and Blueprint (no bundled UI framework), English and 简体中文 interface, light and dark themes. Everything it adds is removed when you disable it. Tested with unit tests and an end-to-end suite in a real Roam graph.

## License

MIT © 2026 Michael Zhang (dragonforce2010)
