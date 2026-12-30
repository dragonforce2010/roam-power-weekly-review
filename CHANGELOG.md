# Changelog

## 1.0.2 — 2026-12-30

- Fixed: a week with a lot in it ran out of the window and could not be scrolled.
- Fixed: a review page that existed but was empty, for example because something linked to it, was opened blank. It is filled now.
- When the review page cannot be written, you are told, and what was written is removed so you can try again.
- The reflection prompts are saved when you leave the field or close the settings, not only with Cmd/Ctrl+Enter.
- Fixed: an old copy of the extension could remove the view of a new one while Roam starts.

## 1.0.1 — 2026-12-26

- Fixed: a redacted item still showed its page title in the AI prompt and the AI tool.
- Fixed: hot topics included pages mentioned only in private blocks.
- Fixed: blocks on a page tagged private (`Tags:: #private`) were not redacted.
- Queries are asynchronous, and only DONE tasks edited since the start of the week are read, so they no longer block Roam's interface.
- `get_weekly_review` accepts at most 31 days, reports the range it was asked for, and defaults to the current week whatever the dashboard shows.
- Fixed: an empty title prefix set every number to 0.
- Fixed: double-clicking “Create review page” could write the page twice.
- Fixed: tasks, topics and page names on the dashboard were unreadable on dark themes.
- Fixed: the word “done” in a task's text turned its due date into a completion date. Use `done:: [[date]]` or `✅ [[date]]`.

## 1.0.0 — 2026-12-01

First release.

- **The review you keep skipping, in seconds.** Blocks written, words, journaled days, tasks done and created, a 7-day chart.
- **Honest data.** Completion dates written in a block win (`completed:: [[date]]`, `✅ [[date]]`); otherwise the last edit is used, and the dashboard says so. Local-midnight week boundaries.
- **A review page that stays linked.** `Weekly Review/2026-W49` with block references (not copies), stats and your reflection prompts. It never overwrites an existing review.
- **AI without keys.** Copy the week as a prompt for any AI, or let Roam AI / MCP agents call `get_weekly_review` (up to 31 days per call) — private blocks redacted.
