/**
 * Weekly Review — Roam Depot entry point.
 */
import React from "react";
import { registerAiTools, registerPalette } from "./core/commands";
import { roamGraph } from "./core/graph";
import { resolveLanguage } from "./core/i18n";
import { startInstance, stopInstance } from "./core/lifecycle";
import { SettingsStore } from "./core/settings-store";
import { StyleSlots } from "./core/style-slots";
import { Toaster, toastCss } from "./core/toast";
import { ReviewController } from "./controller";
import { aiPrompt, type Range, type ReviewData } from "./review";
import { roamData } from "./roam-data";
import { SCHEMA } from "./settings";
import { STRINGS } from "./strings";
import type { OnloadArgs } from "./types";
import { mountView } from "./ui/mount";
import { settingsCss } from "./ui/settings-panel";
import { SettingsTab } from "./ui/SettingsTab";
import css from "./ui/styles.css";

export const VERSION = "1.0.1";
const INSTANCE = "__roamWeeklyReview";
const API_NAME = "roamWeeklyReview";
/** Longest range an agent may ask for: a month. Every extra day adds blocks to read and a pull. */
const TOOL_MAX_DAYS = 31;

const toolDate = (value: unknown): Date | null => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10))) : null);

/** The range in the tool's arguments, or null when none was given. */
function toolRange(args: Record<string, unknown>): Range | null {
  if (args.start === undefined && args.end === undefined) return null;
  const start = toolDate(args.start);
  const end = toolDate(args.end);
  if (!start || !end) throw new Error("Pass both start and end as YYYY-MM-DD, or neither for the current week.");
  if (end <= start) throw new Error("end must be after start (end is exclusive).");
  if (Math.round((end.getTime() - start.getTime()) / 86400000) > TOOL_MAX_DAYS) throw new Error(`The range can be at most ${TOOL_MAX_DAYS} days. Ask for shorter ranges one by one.`);
  return { start, end };
}

export function onloadWith({ extensionAPI }: OnloadArgs, data: ReviewData = roamData()) {
  const lifecycle = startInstance(INSTANCE, "Weekly Review");
  const slots = new StyleSlots("wrv");
  lifecycle.track("style slots", () => slots.removeAll());
  slots.set("ui", css + toastCss("wrv") + settingsCss("wrv"));

  const store = new SettingsStore(extensionAPI, SCHEMA, "Weekly Review");
  const t = () => STRINGS[resolveLanguage(store.get("language"))];
  const graph = roamGraph();
  const controller = new ReviewController(graph, data, store, new Toaster("wrv", lifecycle), t);
  const open = mountView(controller, lifecycle);

  registerPalette(extensionAPI, lifecycle, [
    { label: "Weekly Review: Open", run: open },
    {
      label: "Weekly Review: Create this week's review page",
      run: async () => {
        controller.offset = 0;
        await controller.createPage();
      },
    },
    {
      label: "Weekly Review: Copy this week as an AI prompt",
      run: async () => {
        controller.offset = 0;
        await controller.copyPrompt();
      },
    },
  ]);

  registerAiTools(extensionAPI, lifecycle, [
    {
      name: "get_weekly_review",
      description:
        `Summarises the user's Roam week (or a date range): blocks written, journaled days, tasks done and still open, overdue tasks, new pages, hot topics and highlights. Private-tagged blocks are redacted: their text, their page title and the topics only they mention are left out. Use it to write a weekly review or recap. Dates are YYYY-MM-DD; end is exclusive; at most ${TOOL_MAX_DAYS} days; defaults to the current week.`,
      scope: "read",
      inputSchema: { type: "object", properties: { start: { type: "string" }, end: { type: "string" } } },
      handler: async (args) => {
        const range = toolRange(args) ?? controller.currentWeek();
        const review = await controller.build(range);
        const text = aiPrompt(review);
        return { range: controller.label(range), stats: review.stats, review: text.slice(0, 40_000), truncated: text.length > 40_000 };
      },
    },
  ]);

  void extensionAPI.settings.panel?.create({
    tabTitle: "Roam Power Weekly Review",
    settings: [{ id: "wrv-panel", name: "Roam Power Weekly Review", action: { type: "reactComponent", component: () => React.createElement(SettingsTab, { store, t }) } }],
  });

  const publicApi = { version: VERSION, open, compute: () => controller.compute(), createPage: () => controller.createPage(), copyPrompt: () => controller.copyPrompt(), go: (offset: number) => controller.go(offset), title: () => controller.title() };
  (window as unknown as Record<string, unknown>)[API_NAME] = publicApi;
  lifecycle.track("public api", () => delete (window as unknown as Record<string, unknown>)[API_NAME]);
}

function onload(args: OnloadArgs) {
  onloadWith(args);
}

function onunload() {
  stopInstance(INSTANCE);
}

export default { onload, onunload };
