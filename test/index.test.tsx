import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import extension, { onloadWith } from "../src/index";
import { Lifecycle } from "../src/core/lifecycle";
import { SettingsStore } from "../src/core/settings-store";
import { Toaster } from "../src/core/toast";
import { ReviewController } from "../src/controller";
import { scanData, type ReviewData } from "../src/review";
import { SCHEMA } from "../src/settings";
import { STRINGS } from "../src/strings";
import { ReviewView } from "../src/ui/ReviewView";
import { SettingsTab } from "../src/ui/SettingsTab";
import { FakeGraph } from "./shared/fake-graph";
import { fakeRoam, flush, resetDom, roamShell } from "./shared/fake-roam";

beforeEach(() => {
  resetDom();
  roamShell();
});
afterEach(() => extension.onunload());

describe("lifecycle", () => {
  it("registers the view, commands and AI tool once and removes them on unload", async () => {
    const roam = fakeRoam();
    extension.onload(roam.args);
    extension.onload(roam.args);
    await flush();
    expect(roam.components.has("weekly-review")).toBe(true);
    expect(roam.commands.size).toBe(3);
    expect(roam.tools.has("get_weekly_review")).toBe(true);
    expect(roam.stored.size).toBe(0);
    roam.commands.get("Weekly Review: Open")!();
    expect(roam.openedComponent?.id).toBe("weekly-review");
    extension.onunload();
    await flush();
    expect(roam.components.size + roam.commands.size + roam.tools.size).toBe(0);
    expect(document.querySelectorAll("style[data-wrv-style]")).toHaveLength(0);
  });
});

describe("dashboard", () => {
  it("shows stats, sections and creates the review page from the button (AC-9 quiet week)", async () => {
    const g = new FakeGraph();
    const roam = fakeRoam();
    const life = new Lifecycle();
    const now = new Date(2026, 11, 2, 10);
    const all = () => g.allBlocks().map((b) => ({ uid: b.uid, string: b.string, pageUid: b.pageUid ?? "", pageTitle: b.pageTitle ?? "", createTime: b.createTime, editTime: b.editTime }));
    const controller = new ReviewController(g, scanData(all, () => g.allPages(), g), new SettingsStore(roam.api, SCHEMA, "t"), new Toaster("wrv", life), () => STRINGS.en, () => now);
    roam.openedComponent = { id: "weekly-review", args: [] };
    const root = document.body.appendChild(document.createElement("div"));
    await act(async () => {
      ReactDOM.render(<ReviewView controller={controller} close={() => undefined} />, root);
      await flush();
    });
    expect(root.textContent).toContain("A quiet week");
    expect(root.textContent).toContain("2026-11-30 – 2026-12-06");
    g.now = new Date(2026, 11, 1, 9).getTime();
    g.page("December 1st, 2026", ["{{[[DONE]]}} ship it", "Thoughts on [[Nimbus]]"]);
    await act(async () => {
      await controller.compute();
      await flush();
    });
    expect(root.querySelector(".wrv-stat-value")!.textContent).toBe("2");
    expect(root.textContent).toContain("ship it");
    await act(async () => {
      [...root.querySelectorAll("button")].find((b) => b.textContent === "Create review page")!.click();
      await flush();
    });
    expect(g.pageUidByTitle("Weekly Review/2026-W49")).not.toBeNull();
    expect(roam.opened.at(-1)?.kind).toBe("page");
    // Roam keeps rendering an open component after openPage, so the dashboard must close itself (seen in Roam).
    expect(roam.openedComponent).toBeNull();
    ReactDOM.unmountComponentAtNode(root);
    life.dispose();
  });
});

describe("controller (Depot #1582)", () => {
  const setup = (wrap: (data: ReviewData) => ReviewData = (d) => d) => {
    const g = new FakeGraph();
    const roam = fakeRoam();
    const life = new Lifecycle();
    g.now = new Date(2026, 11, 1, 9).getTime();
    g.page("P", ["{{[[DONE]]}} ship it"]);
    const all = () => g.allBlocks().map((b) => ({ uid: b.uid, string: b.string, pageUid: b.pageUid ?? "", pageTitle: b.pageTitle ?? "", createTime: b.createTime, editTime: b.editTime }));
    const controller = new ReviewController(g, wrap(scanData(all, () => g.allPages(), g)), new SettingsStore(roam.api, SCHEMA, "t"), new Toaster("wrv", life), () => STRINGS.en, () => new Date(2026, 11, 2, 10));
    return { g, controller, life };
  };

  it("two quick clicks on Create review page write the page once", async () => {
    const { g, controller, life } = setup();
    await controller.compute();
    const create = g.createPage.bind(g);
    let created = 0;
    // Roam's write becomes visible a moment later.
    g.createPage = async (title: string) => (created++, await new Promise((r) => setTimeout(r, 5)), create(title));
    const [a, b] = await Promise.all([controller.createPage(), controller.createPage()]);
    expect(a).toBe(b);
    expect(created).toBe(1);
    expect(g.childTexts(a!).filter((t) => t === "✅ Done")).toHaveLength(1);
    life.dispose();
  });

  it("shows the week clicked last even when an earlier query answers later", async () => {
    let first = true;
    const { controller, life } = setup((data) => ({
      ...data,
      blocksTouchedBetween: async (start, end) => {
        const wait = first ? 20 : 0;
        first = false;
        await new Promise((r) => setTimeout(r, wait));
        return data.blocksTouchedBetween(start, end);
      },
    }));
    await Promise.all([controller.go(-1), controller.go(0)]);
    expect(controller.label()).toBe("2026-11-30 – 2026-12-06");
    expect(controller.loading).toBe(false);
    life.dispose();
  });

  it("copies with the redaction that applies now, not when the week was shown", async () => {
    const { g, controller, life } = setup();
    await controller.compute();
    g.set(g.allBlocks()[0].uid, { string: "{{[[DONE]]}} ship it #private" });
    expect(await controller.copyPrompt()).not.toContain("ship it");
    life.dispose();
  });

  it("reports a failed query instead of loading forever", async () => {
    const { controller, life } = setup((data) => ({ ...data, taskBlocks: () => Promise.reject(new Error("timeout")) }));
    expect(await controller.refresh()).toBeNull();
    expect(controller.loading).toBe(false);
    expect(document.querySelector(".wrv-toast")!.textContent).toContain("timeout");
    life.dispose();
  });
});

describe("review page and settings, follow-up (Depot #1582)", () => {
  const setup = () => {
    const g = new FakeGraph();
    const roam = fakeRoam();
    const life = new Lifecycle();
    const store = new SettingsStore(roam.api, SCHEMA, "t");
    const controller = new ReviewController(g, scanData(() => [], () => g.allPages(), g), store, new Toaster("wrv", life), () => STRINGS.en, () => new Date(2026, 11, 2, 10));
    return { g, roam, life, store, controller };
  };

  it("an empty review page counts as not created yet", async () => {
    const { g, controller, life } = setup();
    const uid = g.page("Weekly Review/2026-W49");
    await controller.compute();
    expect(controller.pageExists()).toBe(false);
    expect(await controller.createPage()).toBe(uid);
    expect(g.childTexts(uid)).toContain("🪞 Reflection");
    expect(controller.pageExists()).toBe(true);
    life.dispose();
  });

  it("says so when the page cannot be written, and does not open it", async () => {
    const { g, roam, controller, life } = setup();
    g.createBlock = async () => Promise.reject(new Error("offline"));
    expect(await controller.createPage()).toBeNull();
    expect(document.querySelector(".wrv-toast")!.textContent).toContain("Could not write the review page: offline");
    expect(roam.opened).toEqual([]);
    life.dispose();
  });

  it("saves the reflection prompts when the field loses focus or the settings close", async () => {
    const { store, life } = setup();
    const root = document.body.appendChild(document.createElement("div"));
    const type = (value: string) =>
      act(async () => {
        const area = root.querySelector("textarea")!;
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, value);
        area.dispatchEvent(new Event("input", { bubbles: true }));
      });
    await act(async () => void ReactDOM.render(<SettingsTab store={store} t={() => STRINGS.en} />, root));
    await type("What did I learn?");
    await act(async () => void root.querySelector("textarea")!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
    expect(store.get("prompts")).toBe("What did I learn?");
    await type("What next?");
    await act(async () => void ReactDOM.unmountComponentAtNode(root));
    expect(store.get("prompts")).toBe("What next?");
    life.dispose();
  });

  // Roam can load the cached and the fresh copy as separate modules; a counter inside the module is 1 in both.
  it("an old copy of the extension does not unregister the view of a new one", async () => {
    vi.resetModules();
    const cached = (await import("../src/ui/mount"));
    vi.resetModules();
    const fresh = (await import("../src/ui/mount"));
    expect(cached.mountView).not.toBe(fresh.mountView);
    const { controller } = setup();
    const components = new Map<string, unknown>();
    Object.assign(window.roamAlphaAPI!.ui.mainWindow, { registerComponent: (id: string, view: unknown) => void components.set(id, view), unregisterComponent: (id: string) => void components.delete(id) });
    const [first, second] = [new Lifecycle(), new Lifecycle()];
    cached.mountView(controller, first);
    fresh.mountView(controller, second);
    const view = components.get("weekly-review");
    first.dispose();
    await flush();
    expect(components.get("weekly-review")).toBe(view);
    second.dispose();
    await flush();
    expect(components.size).toBe(0);
  });
});

describe("get_weekly_review (Depot #1582)", () => {
  const tool = async () => {
    const roam = fakeRoam();
    const ranges: [number, number][] = [];
    const data: ReviewData = { ...scanData(() => [], () => [], { ancestors: () => [], children: () => [] }), blocksTouchedBetween: async (start, end) => (ranges.push([start, end]), []) };
    onloadWith(roam.args, data);
    const call = async (args: Record<string, unknown>) => (await roam.tools.get("get_weekly_review")!.handler(args)) as { range: string };
    return { roam, ranges, call };
  };

  it("refuses ranges longer than 31 days without querying", async () => {
    const { ranges, call } = await tool();
    await expect(call({ start: "2000-01-01", end: "2026-12-01" })).rejects.toThrow("31 days");
    await expect(call({ start: "2026-12-01" })).rejects.toThrow("both");
    await expect(call({ start: "2026-12-08", end: "2026-12-01" })).rejects.toThrow("after start");
    expect(ranges).toEqual([]);
    expect((await call({ start: "2026-10-01", end: "2026-11-01" })).range).toBe("2026-10-01 – 2026-10-31");
  });

  it("reports the range it was asked for, and defaults to the current week whatever the dashboard shows", async () => {
    const { ranges, call } = await tool();
    const api = (window as unknown as { roamWeeklyReview: { go: (n: number) => Promise<unknown>; title: () => string } }).roamWeeklyReview;
    await api.go(-3);
    const shown = api.title();
    expect((await call({ start: "2026-11-02", end: "2026-11-09" })).range).toBe("2026-11-02 – 2026-11-08");
    await call({});
    const [start, end] = ranges.at(-1)!;
    expect(start <= Date.now() && Date.now() < end).toBe(true);
    expect(api.title()).toBe(shown);
  });
});
