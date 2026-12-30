import { beforeEach, describe, expect, it } from "vitest";
import { buildReview, completionDate, countWords, createReviewPage, reviewOutline, reviewTitle, scanData, weekRange, aiPrompt, type ReviewOptions } from "../src/review";
import { roamData } from "../src/roam-data";
import { FakeGraph } from "./shared/fake-graph";
import { fakeRoam } from "./shared/fake-roam";

const at = (d: number, h = 10, m = 0) => new Date(2026, 10, d, h, m).getTime(); // November 2026
let g: FakeGraph;
const options: ReviewOptions = { weekStart: 1, titlePrefix: "Weekly Review/", highlightTag: "highlight", redactTags: ["private"], today: new Date(2026, 11, 1) };
const data = () =>
  scanData(
    () => g.allBlocks().map((b) => ({ uid: b.uid, string: b.string, pageUid: b.pageUid ?? "", pageTitle: b.pageTitle ?? "", createTime: b.createTime, editTime: b.editTime })),
    () => g.allPages(),
    g,
  );
const add = (page: string, text: string, created: number, edited = created) => {
  const p = g.page(page);
  return g.add(p, text, { createTime: created, editTime: edited });
};

beforeEach(() => {
  g = new FakeGraph();
  g.now = at(1);
});

describe("periods and titles (FR-1, FR-8)", () => {
  it("computes Monday- and Sunday-based weeks in local time", () => {
    const tue = new Date(2026, 11, 1);
    expect(weekRange(tue, 1)).toEqual({ start: new Date(2026, 10, 30), end: new Date(2026, 11, 7) });
    expect(weekRange(tue, 0, -1)).toEqual({ start: new Date(2026, 10, 22), end: new Date(2026, 10, 29) });
  });

  it("uses ISO week titles for Monday weeks and date ranges otherwise", () => {
    expect(reviewTitle(weekRange(new Date(2026, 11, 1), 1), options)).toBe("Weekly Review/2026-W49");
    expect(reviewTitle(weekRange(new Date(2026, 11, 1), 0), { ...options, weekStart: 0 })).toBe("Weekly Review/2026-11-29 → 2026-12-05");
  });
});

describe("building the review", () => {
  const week = { start: new Date(2026, 10, 23), end: new Date(2026, 10, 30) }; // Mon 23 – Sun 29

  it("counts blocks, words and journaled days; ignores empty, roam/* and review pages (FR-2)", async () => {
    add("November 23rd, 2026", "Kickoff with the design team", at(23));
    add("November 23rd, 2026", "", at(23));
    add("November 25th, 2026", "周三 读书笔记", at(25));
    add("roam/templates", "template text", at(24));
    add("Weekly Review/2026-W47", "old review", at(24));
    add("Project", "outside the week", at(30));
    g.set(g.pageUidByTitle("November 23rd, 2026")!, { uid: "11-23-2026" });
    const review = await buildReview(g, data(), week, options);
    expect(review.stats.blocks).toBe(2);
    expect(review.stats.words).toBe(5 + 6);
    expect(review.perDay.map((d) => d.blocks)).toEqual([1, 0, 1, 0, 0, 0, 0]);
  });

  it("counts a block written at 23:30 for that day and 00:10 for the next (AC-5)", async () => {
    add("P", "late night", at(24, 23, 30));
    add("P", "early morning", at(25, 0, 10));
    expect((await buildReview(g, data(), week, options)).perDay.map((d) => d.blocks)).toEqual([0, 1, 1, 0, 0, 0, 0]);
  });

  it("dates completions by their timestamp first, else by last edit (FR-3, AC-6)", async () => {
    add("P", "{{[[DONE]]}} shipped beta completed:: [[November 24th, 2026]]", at(10), at(27));
    add("P", "{{[[DONE]]}} old task finished elsewhere ✅ [[November 2nd, 2026]]", at(1), at(26));
    add("P", "{{[[DONE]]}} wrote docs", at(20), at(28));
    add("P", "{{[[DONE]]}} edited later", at(20), at(30));
    const review = await buildReview(g, data(), week, options);
    expect(review.done.map((d) => d.text)).toEqual(["shipped beta completed:: November 24th, 2026", "wrote docs"]);
    expect(completionDate({ uid: "x", string: "{{[[DONE]]}} a ✅ [[November 2nd, 2026]]", pageUid: "", pageTitle: "", createTime: 0, editTime: 0 })?.getDate()).toBe(2);
    // Other plugins write ISO timestamps on a child line (seen in Roam): "completed:: 2026-10-24T09:15:00-06:00".
    const iso = completionDate({ uid: "x", string: "{{[[DONE]]}} Triage bugs #engineering\ncompleted:: 2026-10-24T09:15:00-06:00", pageUid: "", pageTitle: "", createTime: 0, editTime: 0 });
    expect([iso?.getFullYear(), iso?.getMonth(), iso?.getDate()]).toEqual([2026, 9, 24]);
    expect(completionDate({ uid: "x", string: "{{[[DONE]]}} b\ndone:: 2026-11-02", pageUid: "", pageTitle: "", createTime: 0, editTime: 0 })?.getDate()).toBe(2);
  });

  it("lists open tasks created this week and overdue tasks by due date (FR-4)", async () => {
    add("P", "{{[[TODO]]}} draft roadmap", at(24));
    add("P", "{{[[TODO]]}} old task", at(1));
    add("P", "{{[[TODO]]}} pay invoice [[November 28th, 2026]]", at(2));
    add("P", "{{[[TODO]]}} renew passport [[November 20th, 2026]]", at(2));
    add("P", "{{[[TODO]]}} future [[December 20th, 2026]]", at(2));
    const review = await buildReview(g, data(), week, options);
    expect(review.open.map((o) => o.text)).toEqual(["draft roadmap"]);
    expect(review.overdue.map((o) => o.text)).toEqual(["renew passport November 20th, 2026", "pay invoice November 28th, 2026"]);
  });

  it("finds new pages and hot topics without system pages (FR-5, FR-6, AC-7)", async () => {
    g.now = at(24);
    g.page("Nimbus");
    g.page("November 24th, 2026");
    for (let i = 0; i < 3; i++) add("Log", `notes on [[Nimbus]] and [[DONE]] #highlight [[November 24th, 2026]]`, at(24));
    add("Log", "a ^^key insight^^ about [[Pricing]]", at(25));
    add("Log", "secret #private", at(25));
    const review = await buildReview(g, data(), week, options);
    expect(review.newPages.map((p) => p.title)).toEqual(["Nimbus", "Log", "Pricing"]);
    expect(review.hot).toEqual([
      { title: "Nimbus", count: 3 },
      { title: "Pricing", count: 1 },
    ]);
    expect(review.highlights.map((h) => h.text)).toEqual(["notes on Nimbus and DONE highlight November 24th, 2026", "notes on Nimbus and DONE highlight November 24th, 2026", "notes on Nimbus and DONE highlight November 24th, 2026", "a key insight about Pricing"]);
  });
  it("lists a multi-line block by its first line only (seen in Roam)", async () => {
    g.now = at(24);
    add("Log", "{{[[TODO]]}} Walk #habit-tracker\nhabit:: Walk\nscheduled:: [[November 25th, 2026]]", at(24));
    const review = await buildReview(g, data(), week, options);
    expect(review.open.map((o) => o.text)).toEqual(["Walk habit-tracker"]);
  });

  it("does not count attribute names as hot topics (seen in Roam)", async () => {
    // In a real graph every `Type:: …` / `Status:: …` block referenced its attribute page, so
    // "Type" and "Demo" crowded real topics out of the top 10.
    g.now = at(24);
    for (let i = 0; i < 4; i++) add("Log", `Type:: [[Meeting]]`, at(24));
    for (let i = 0; i < 4; i++) add("Log", `**Status**:: shipped [[Nimbus]]`, at(24));
    const review = await buildReview(g, data(), week, options);
    expect(review.hot).toEqual([
      { title: "Meeting", count: 4 },
      { title: "Nimbus", count: 4 },
    ]);
  });
});

describe("review page and AI prompt (AC-3, AC-4, AC-8)", () => {
  const week = { start: new Date(2026, 10, 23), end: new Date(2026, 10, 30) };
  it("writes block references, stats and prompts; never overwrites an existing page", async () => {
    const t = add("P", "{{[[DONE]]}} shipped", at(24));
    const review = await buildReview(g, data(), { start: new Date(2026, 10, 23), end: new Date(2026, 10, 30) }, options);
    const outline = reviewOutline(review, ["What went well?", " "], options);
    const first = await createReviewPage(g, "Weekly Review/2026-W48", outline);
    expect(first.created).toBe(true);
    const texts = g.childTexts(first.uid);
    expect(texts[0]).toBe("#[[Weekly Review]] [[November 23rd, 2026]] → [[November 29th, 2026]]");
    expect(texts).toContain("✅ Done");
    const done = g.children(first.uid).find((b) => b.string === "✅ Done")!;
    expect(done.heading).toBe(3);
    expect(g.childTexts(done.uid)).toEqual([`((${t}))`]);
    expect(texts).toContain("🪞 Reflection");
    const writes = g.writes.length;
    expect(await createReviewPage(g, "Weekly Review/2026-W48", outline)).toEqual({ uid: first.uid, created: false });
    expect(g.writes.length).toBe(writes);
  });

  // Depot PR #1582, follow-up: a page that existed only because something linked to it was opened blank.
  it("fills an existing page that has no content, and only then (#1582)", async () => {
    const outline = [{ text: "Head", children: [{ text: "item", children: [] }] }, { text: "Tail", children: [] }];
    const linked = g.page("W/1");
    expect(await createReviewPage(g, "W/1", outline)).toEqual({ uid: linked, created: true });
    expect(g.childTexts(linked)).toEqual(["Head", "Tail"]);
    const opened = g.page("W/2", [""]); // Roam adds an empty block when such a page is opened
    expect((await createReviewPage(g, "W/2", outline)).created).toBe(true);
    expect(g.childTexts(opened)).toEqual(["Head", "Tail", ""]);
    const mine = g.page("W/3", ["", ["my note"]]);
    expect((await createReviewPage(g, "W/3", outline)).created).toBe(false);
    expect(g.childTexts(mine)).toEqual([""]);
  });

  it("leaves nothing half-written when a write fails, so it can be tried again (#1582)", async () => {
    const outline = [{ text: "Head", children: [{ text: "item", children: [] }] }, { text: "Tail", children: [] }];
    for (let failing = 1; failing <= 3; failing++) {
      const title = `W/${failing}`;
      const create = g.createBlock.bind(g);
      let calls = 0;
      g.createBlock = async (...args) => {
        if (++calls === failing) throw new Error("offline");
        return create(...args);
      };
      await expect(createReviewPage(g, title, outline)).rejects.toThrow("offline");
      const uid = g.pageUidByTitle(title)!;
      expect(g.childTexts(uid)).toEqual([]);
      expect((await createReviewPage(g, title, outline)).created).toBe(true);
      expect(g.childTexts(uid)).toEqual(["Head", "Tail"]);
    }
  });

  it("redacts private items in the AI prompt, page title included (Depot #1582)", async () => {
    // The page title of a redacted item used to stay: "- [redacted] (Therapy notes with Dr X)".
    add("Therapy notes with Dr X", "{{[[DONE]]}} breathing exercise #private", at(24));
    add("P", "{{[[DONE]]}} shipped", at(24));
    const prompt = aiPrompt(await buildReview(g, data(), week, options));
    expect(prompt).toContain("- [redacted]\n");
    expect(prompt).toContain("- shipped (P)");
    expect(prompt).not.toMatch(/Therapy|breathing/);
  });

  it("redacts children of private blocks and every block of a private page (Depot #1582)", async () => {
    const parent = add("P", "clinic #private", at(1));
    g.add(parent, "{{[[TODO]]}} call the clinic", { createTime: at(24), editTime: at(24) });
    add("Salary", "Tags:: #private", at(1));
    add("Salary", "{{[[TODO]]}} ask for a raise", at(24));
    add("Offsite #private", "{{[[TODO]]}} book the venue", at(24));
    add("Diary", "just a line tagged #private", at(24)); // a tagged line does not hide its whole page
    add("Diary", "{{[[TODO]]}} buy milk", at(24));
    const review = await buildReview(g, data(), week, options);
    expect(review.open.map((o) => [o.text, o.private])).toEqual([
      ["call the clinic", true],
      ["ask for a raise", true],
      ["book the venue", true],
      ["buy milk", false],
    ]);
    expect(aiPrompt(review)).not.toMatch(/clinic|raise|venue|Salary|Offsite/);
  });

  it("leaves topics that appear only in private blocks out of the hot topics (Depot #1582)", async () => {
    add("P", "session about [[Divorce]] #private", at(24));
    add("P", "planning [[Nimbus]]", at(24));
    const review = await buildReview(g, data(), week, options);
    expect(review.hot).toEqual([{ title: "Nimbus", count: 1 }]);
    expect(aiPrompt(review)).not.toContain("Divorce");
  });

  it("an empty title prefix excludes nothing (Depot #1582)", async () => {
    // "".startsWith matched every page, so every stat was 0.
    add("P", "hello world", at(24));
    expect((await buildReview(g, data(), week, { ...options, titlePrefix: "" })).stats.blocks).toBe(1);
  });

  it("takes a completion date only from an attribute or ✅ (Depot #1582)", () => {
    const date = (string: string) => completionDate({ uid: "x", string: `{{[[DONE]]}} ${string}`, pageUid: "", pageTitle: "", createTime: 0, editTime: 0 })?.getDate() ?? null;
    expect(date("get it done [[November 2nd, 2026]]")).toBeNull(); // a due date
    expect(date("finished 2026-11-02 report")).toBeNull();
    expect(date("a done:: [[November 2nd, 2026]]")).toBe(2);
    expect(date("a ✅ [[November 2nd, 2026]]")).toBe(2);
    expect(date("a ✅ 2026-11-02")).toBe(2);
  });

  it("counts CJK characters and latin words", () => {
    expect(countWords("Read [[Dune]] 三章 today")).toBe(5);
  });
});

describe("queries (Depot #1582)", () => {
  const record = () => {
    fakeRoam();
    const queries: string[] = [];
    const roam = (window as unknown as { roamAlphaAPI: { q: unknown; data: { q: unknown; async: { q: unknown } } } }).roamAlphaAPI;
    const sync = () => {
      throw new Error("synchronous query blocks the UI");
    };
    roam.q = sync;
    roam.data.q = sync;
    roam.data.async.q = async (query: string) => (queries.push(query), []);
    return queries;
  };

  it("only uses Roam's async queries, and loads DONE tasks from the range start on", async () => {
    const queries = record();
    const start = new Date(2026, 10, 23);
    await buildReview(g, roamData(), { start, end: new Date(2026, 10, 30) }, options);
    const done = queries.filter((q) => q.includes('"DONE"'));
    expect(done).toHaveLength(1);
    expect(done[0]).toContain(":edit/time");
    expect(done[0]).toContain(String(start.getTime()));
  });

  it("scans the blocks once for a range that has not ended", async () => {
    const queries = record();
    const now = Date.now();
    await roamData().blocksTouchedBetween(now - 86400000, now + 86400000);
    expect(queries).toHaveLength(1);
    await roamData().blocksTouchedBetween(now - 3 * 86400000, now - 86400000);
    expect(queries).toHaveLength(3);
  });
});
