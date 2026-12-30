/**
 * Builds the week's review from the graph: stats, finished and open tasks, new pages,
 * hot topics and highlights. Periods use local midnight boundaries, start inclusive,
 * end exclusive.
 */
import { addDays, dnpTitle, dnpUid, isoDate, isoWeek, parseDnpTitle, startOfDay, startOfWeek } from "./core/dates";
import type { Graph, PageInfo } from "./core/graph";
import { parseRefs, taskState, visibleText } from "./core/roam-syntax";

export interface Range {
  start: Date;
  end: Date;
}

export interface BlockLite {
  uid: string;
  string: string;
  pageUid: string;
  pageTitle: string;
  createTime: number;
  editTime: number;
}

/** Graph reads the review needs (Datalog in Roam, scans in tests). */
export interface ReviewData {
  blocksTouchedBetween(start: number, end: number): Promise<BlockLite[]>;
  /** Every TODO block, and the DONE blocks edited at or after `since`. */
  taskBlocks(since: number): Promise<BlockLite[]>;
  pagesCreatedBetween(start: number, end: number): Promise<PageInfo[]>;
  /** Uids of private blocks and pages; every block of a private page is private too. */
  privateUids(tags: string[]): Promise<Set<string>>;
  completionDate(block: BlockLite): Date | null;
}

export interface ReviewOptions {
  weekStart: 0 | 1;
  titlePrefix: string;
  highlightTag: string;
  redactTags: string[];
  today: Date;
}

export interface Item {
  uid: string;
  text: string;
  pageTitle: string;
  /** Carries a redaction tag itself, or through a parent block or its page. */
  private: boolean;
}

export interface Review {
  range: Range;
  stats: { blocks: number; words: number; daysJournaled: number; days: number; newPages: number; done: number; created: number };
  perDay: { date: Date; blocks: number }[];
  done: Item[];
  open: Item[];
  overdue: (Item & { due: Date })[];
  newPages: { uid: string; title: string }[];
  hot: { title: string; count: number }[];
  highlights: Item[];
}

export function weekRange(today: Date, weekStart: 0 | 1, offsetWeeks = 0): Range {
  const start = addDays(startOfWeek(today, weekStart), offsetWeeks * 7);
  return { start, end: addDays(start, 7) };
}

export function reviewTitle(range: Range, options: Pick<ReviewOptions, "weekStart" | "titlePrefix">): string {
  const days = Math.round((range.end.getTime() - range.start.getTime()) / 86400000);
  if (options.weekStart === 1 && days === 7 && range.start.getDay() === 1) {
    const { year, week } = isoWeek(range.start);
    return `${options.titlePrefix}${year}-W${String(week).padStart(2, "0")}`;
  }
  return `${options.titlePrefix}${isoDate(range.start)} → ${isoDate(addDays(range.end, -1))}`;
}

export function countWords(text: string): number {
  const clean = visibleText(text).replace(/\(\([\w-]+\)\)/g, " ");
  const cjk = clean.match(/[぀-ヿ㐀-䶿一-鿿가-힯]/g)?.length ?? 0;
  const latin = clean.replace(/[぀-ヿ㐀-䶿一-鿿가-힯]/g, " ").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return cjk + latin;
}

const SYSTEM_PAGES = new Set(["TODO", "DONE", "Weekly Review"]);

export async function buildReview(graph: Pick<Graph, "children">, data: ReviewData, range: Range, options: ReviewOptions): Promise<Review> {
  const start = range.start.getTime();
  const end = range.end.getTime();
  const within = (t: number) => t >= start && t < end;
  const reviewPage = (title: string) => (options.titlePrefix !== "" && title.startsWith(options.titlePrefix)) || title === "Weekly Review";
  const ignoredPage = (title: string) => title.startsWith("roam/") || reviewPage(title);
  const [touchedBlocks, taskBlocks, createdPages, privateUids] = await Promise.all([
    data.blocksTouchedBetween(start, end),
    data.taskBlocks(start),
    data.pagesCreatedBetween(start, end),
    data.privateUids(options.redactTags),
  ]);
  const isPrivate = (b: BlockLite) => privateUids.has(b.uid) || privateUids.has(b.pageUid);
  const touched = touchedBlocks.filter((b) => !ignoredPage(b.pageTitle));
  const created = touched.filter((b) => within(b.createTime) && b.string.trim());
  const toItem = (b: BlockLite): Item => ({ uid: b.uid, text: visibleText(b.string.split("\n")[0]), pageTitle: b.pageTitle, private: isPrivate(b) });

  const perDay: Review["perDay"] = [];
  for (let day = range.start; day < range.end; day = addDays(day, 1)) {
    const next = addDays(day, 1).getTime();
    perDay.push({ date: day, blocks: created.filter((b) => b.createTime >= day.getTime() && b.createTime < next).length });
  }
  let daysJournaled = 0;
  for (const { date } of perDay) if (graph.children(dnpUid(date)).some((b) => b.string.trim())) daysJournaled++;

  const tasks = taskBlocks.filter((b) => !ignoredPage(b.pageTitle));
  const done = tasks.filter((b) => taskState(b.string) === "done" && within((data.completionDate(b) ?? new Date(b.editTime)).getTime()));
  const open = tasks.filter((b) => taskState(b.string) === "todo" && within(b.createTime));
  const today = startOfDay(options.today).getTime();
  const overdue = tasks
    .filter((b) => taskState(b.string) === "todo")
    .map((b) => {
      const dates = parseRefs(b.string).pages.map(parseDnpTitle).filter((d): d is Date => d !== null);
      const due = dates.sort((x, y) => x.getTime() - y.getTime())[0];
      return due && due.getTime() < today ? { ...toItem(b), due } : null;
    })
    .filter((x): x is Item & { due: Date } => x !== null)
    .sort((a, b) => a.due.getTime() - b.due.getTime())
    .slice(0, 20);

  const newPages = createdPages
    .filter((p) => !parseDnpTitle(p.title) && !ignoredPage(p.title) && !SYSTEM_PAGES.has(p.title) && p.title !== options.highlightTag && !options.redactTags.includes(p.title))
    .sort((a, b) => a.createTime - b.createTime)
    .map((p) => ({ uid: p.uid, title: p.title }));

  const counts = new Map<string, number>();
  for (const b of touched) {
    if (isPrivate(b)) continue;
    const attribute = /^([^:\n`]+?)::/.exec(b.string)?.[1].replace(/^\*\*|\*\*$/g, "");
    for (const title of parseRefs(b.string).pages) {
      if (title === attribute || SYSTEM_PAGES.has(title) || parseDnpTitle(title) || ignoredPage(title) || title === options.highlightTag || options.redactTags.includes(title)) continue;
      counts.set(title, (counts.get(title) ?? 0) + 1);
    }
  }
  const hot = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([title, count]) => ({ title, count }));

  const highlights = touched.filter((b) => /\^\^.+?\^\^/.test(b.string) || (options.highlightTag && parseRefs(b.string).pages.includes(options.highlightTag))).map(toItem);

  return {
    range,
    stats: {
      blocks: created.length,
      words: created.reduce((n, b) => n + countWords(b.string), 0),
      daysJournaled,
      days: perDay.length,
      newPages: newPages.length,
      done: done.length,
      created: open.length + tasks.filter((b) => taskState(b.string) === "done" && within(b.createTime)).length,
    },
    perDay,
    done: done.map(toItem),
    open: open.map(toItem),
    overdue,
    newPages,
    hot,
    highlights,
  };
}

/** Outline for the review page: block references (not copies), stats and reflection prompts. */
export interface OutlineNode {
  text: string;
  children: OutlineNode[];
  heading?: number;
}

export function reviewOutline(review: Review, prompts: string[], options: Pick<ReviewOptions, "today">): OutlineNode[] {
  const s = review.stats;
  const ref = (uid: string): OutlineNode => ({ text: `((${uid}))`, children: [] });
  const section = (title: string, children: OutlineNode[]): OutlineNode[] => (children.length ? [{ text: title, heading: 3, children }] : []);
  return [
    { text: `#[[Weekly Review]] [[${dnpTitle(review.range.start)}]] → [[${dnpTitle(addDays(review.range.end, -1))}]]`, children: [] },
    { text: `**Stats**: ${s.blocks} blocks · ${s.words} words · ${s.daysJournaled}/${s.days} days journaled · ${s.newPages} new pages · ${s.done} done · ${s.created} new tasks`, children: [] },
    ...section("✅ Done", review.done.map((i) => ref(i.uid))),
    ...section("⏳ Still open", review.open.map((i) => ref(i.uid))),
    ...section("⚠️ Overdue", review.overdue.map((i) => ref(i.uid))),
    ...section("🌱 New pages", review.newPages.map((p) => ({ text: `[[${p.title}]]`, children: [] }))),
    ...section("🔥 Hot topics", review.hot.map((h) => ({ text: `[[${h.title}]] (${h.count})`, children: [] }))),
    ...section("✨ Highlights", review.highlights.map((i) => ref(i.uid))),
    ...section("🪞 Reflection", prompts.filter((p) => p.trim()).map((p) => ({ text: `**${p.trim()}**`, children: [{ text: "", children: [] }] }))),
    { text: `Created on [[${dnpTitle(options.today)}]] with Weekly Review`, children: [] },
  ];
}

/** Plain Markdown of the week for any AI. A private item shows neither its text nor its page title. */
export function aiPrompt(review: Review): string {
  const line = (i: Item) => (i.private ? "- [redacted]" : `- ${i.text} (${i.pageTitle})`);
  const s = review.stats;
  return [
    `Write a short, honest weekly review from my notes for ${isoDate(review.range.start)} – ${isoDate(addDays(review.range.end, -1))}: what I accomplished, open loops, themes, and one suggestion for next week.`,
    "",
    `Stats: ${s.blocks} blocks, ${s.words} words, ${s.daysJournaled}/${s.days} days journaled, ${s.newPages} new pages, ${s.done} tasks done, ${s.created} new tasks.`,
    "",
    "## Done",
    ...review.done.map(line),
    "",
    "## Still open",
    ...review.open.map(line),
    "",
    "## Overdue",
    ...review.overdue.map(line),
    "",
    "## Hot topics",
    ...review.hot.map((h) => `- ${h.title} (${h.count})`),
    "",
    "## Highlights",
    ...review.highlights.map(line),
  ].join("\n");
}

/** The page's uid when it has content. A page that was only linked to, or opened once, is still empty. */
export function writtenPage(graph: Graph, title: string): string | null {
  const uid = graph.pageUidByTitle(title);
  return uid && graph.children(uid).some((b) => b.string.trim() || b.childUids.length) ? uid : null;
}

/** Writes the review page unless it has content already. When a write fails, what was written is removed, so trying again starts clean. */
export async function createReviewPage(graph: Graph, title: string, outline: OutlineNode[]): Promise<{ uid: string; created: boolean }> {
  const existing = writtenPage(graph, title);
  if (existing) return { uid: existing, created: false };
  const uid = graph.pageUidByTitle(title) ?? (await graph.createPage(title));
  const sections: string[] = [];
  const create = async (parent: string, order: number | "last", node: OutlineNode): Promise<void> => {
    const child = await graph.createBlock(parent, order, { string: node.text, ...(node.heading ? { heading: node.heading } : {}) });
    if (parent === uid) sections.push(child);
    for (const inner of node.children) await create(child, "last", inner);
  };
  try {
    for (const [order, node] of outline.entries()) await create(uid, order, node);
  } catch (error) {
    for (const section of sections) await graph.deleteBlock(section).catch(() => undefined);
    throw error;
  }
  return { uid, created: true };
}

const taggedWith = (text: string, tags: string[]) => parseRefs(text).pages.some((p) => tags.includes(p));

/** Whether a page's top-level block tags the whole page: an attribute such as `Tags:: #private`. */
export function tagsPage(text: string, tags: string[]): boolean {
  const attribute = /^[^:\n`]+::/.exec(text);
  return attribute !== null && taggedWith(text.slice(attribute[0].length), tags);
}

/** Test/fallback implementation of ReviewData over any Graph that can list all blocks. */
export function scanData(all: () => BlockLite[], pages: () => PageInfo[], graph: Pick<Graph, "ancestors" | "children">): ReviewData {
  return {
    blocksTouchedBetween: (start, end) => Promise.resolve(all().filter((b) => (b.createTime >= start && b.createTime < end) || (b.editTime >= start && b.editTime < end))),
    taskBlocks: (since) => Promise.resolve(all().filter((b) => taskState(b.string) === "todo" || (taskState(b.string) === "done" && b.editTime >= since))),
    privateUids: (tags) => {
      const blocks = all();
      const tagged = new Set(blocks.filter((b) => taggedWith(b.string, tags)).map((b) => b.uid));
      const uids = new Set([
        ...blocks.filter((b) => [b.uid, ...graph.ancestors(b.uid)].some((uid) => tagged.has(uid))).map((b) => b.uid),
        ...pages().filter((p) => tags.includes(p.title) || taggedWith(p.title, tags) || graph.children(p.uid).some((b) => tagsPage(b.string, tags))).map((p) => p.uid),
      ]);
      return Promise.resolve(uids);
    },
    pagesCreatedBetween: (start, end) => Promise.resolve(pages().filter((p) => p.createTime >= start && p.createTime < end)),
    completionDate,
  };
}

/**
 * Completion date written into a DONE block: "completed:: [[date]]", "done:: [[date]]", "✅ [[date]]",
 * or an ISO date other plugins write, "completed:: 2026-10-24T09:15:00-06:00" (day taken as written).
 * The plain word "done" does not count: "get it done [[date]]" names a due date.
 */
export function completionDate(block: BlockLite): Date | null {
  const text = block.string.replace(/^\{\{\[\[DONE\]\]\}\}/, "");
  const match = /(?:\b(?:completed|done|finished)::|✅)\s*\[\[([^\]]+)\]\]/i.exec(text);
  if (match) return parseDnpTitle(match[1]);
  const iso = /(?:\b(?:completed|done|finished)::|✅)\s*(\d{4})-(\d{2})-(\d{2})(?!\d)/i.exec(text);
  return iso ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) : null;
}
