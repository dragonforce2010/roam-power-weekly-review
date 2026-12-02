import { LANGUAGE_SETTINGS } from "./core/i18n";
import { def } from "./core/settings-store";

export const WEEK_STARTS = ["monday", "sunday"] as const;

export const SCHEMA = {
  weekStart: def.choice("wrv-week-start", "monday", WEEK_STARTS),
  titlePrefix: def.text("wrv-title-prefix", "Weekly Review/"),
  prompts: def.text("wrv-prompts", "What went well?\nWhat did I learn?\nWhat will I focus on next week?"),
  highlightTag: def.text("wrv-highlight-tag", "highlight"),
  redactTags: def.text("wrv-redact-tags", "private, confidential"),
  language: def.choice("wrv-language", "auto", LANGUAGE_SETTINGS),
};

export type Settings = typeof SCHEMA;
