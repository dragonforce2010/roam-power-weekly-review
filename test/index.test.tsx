import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import extension from "../src/index";
import { Lifecycle } from "../src/core/lifecycle";
import { SettingsStore } from "../src/core/settings-store";
import { Toaster } from "../src/core/toast";
import { ReviewController } from "../src/controller";
import { scanData } from "../src/review";
import { SCHEMA } from "../src/settings";
import { STRINGS } from "../src/strings";
import { ReviewView } from "../src/ui/ReviewView";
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
    const controller = new ReviewController(g, scanData(all, () => g.allPages()), new SettingsStore(roam.api, SCHEMA, "t"), new Toaster("wrv", life), () => STRINGS.en, () => now);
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
      controller.compute();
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
