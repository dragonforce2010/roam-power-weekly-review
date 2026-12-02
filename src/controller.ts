import { addDays, isoDate, startOfDay } from "./core/dates";
import { copyText, openInMainWindow } from "./core/dom";
import type { Graph } from "./core/graph";
import { fill } from "./core/i18n";
import { parseRefs } from "./core/roam-syntax";
import type { SettingsStore } from "./core/settings-store";
import type { Toaster } from "./core/toast";
import { aiPrompt, buildReview, createReviewPage, reviewOutline, reviewTitle, weekRange, type Review, type ReviewData, type ReviewOptions } from "./review";
import type { Settings } from "./settings";
import type { Strings } from "./strings";

const list = (value: string) =>
  value
    .split(/[,\n]/)
    .map((x) => x.trim().replace(/^#/, ""))
    .filter(Boolean);

export class ReviewController {
  offset = 0;
  review: Review | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly graph: Graph,
    private readonly data: ReviewData,
    readonly store: SettingsStore<Settings>,
    private readonly toaster: Toaster,
    readonly t: () => Strings,
    private readonly now: () => Date = () => new Date(),
  ) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of [...this.listeners]) listener();
  }

  options(): ReviewOptions {
    return {
      weekStart: this.store.get("weekStart") === "sunday" ? 0 : 1,
      titlePrefix: this.store.get("titlePrefix"),
      highlightTag: this.store.get("highlightTag").trim().replace(/^#/, ""),
      redactTags: list(this.store.get("redactTags")),
      today: startOfDay(this.now()),
    };
  }

  title(): string {
    return this.review ? reviewTitle(this.review.range, this.options()) : "";
  }

  pageExists(): boolean {
    return !!this.review && this.graph.pageUidByTitle(this.title()) !== null;
  }

  compute(): Review {
    const options = this.options();
    this.review = buildReview(this.graph, this.data, weekRange(options.today, options.weekStart, this.offset), options);
    this.emit();
    return this.review;
  }

  go(offset: number): void {
    this.offset = Math.min(0, offset);
    this.compute();
  }

  label(): string {
    if (!this.review) return "";
    const { start, end } = this.review.range;
    return `${isoDate(start)} – ${isoDate(addDays(end, -1))}`;
  }

  async createPage(): Promise<string | null> {
    const review = this.review ?? this.compute();
    const title = this.title();
    const prompts = this.store.get("prompts").split("\n");
    const { uid, created } = await createReviewPage(this.graph, title, reviewOutline(review, prompts, this.options()));
    if (created) this.toaster.show({ message: fill(this.t().createdToast, { title }), intent: "success" });
    await openInMainWindow({ page: { uid } });
    this.emit();
    return uid;
  }

  redacted(uid: string): boolean {
    const tags = this.options().redactTags;
    const chain = [...this.graph.ancestors(uid), uid];
    return chain.some((id) => parseRefs(this.graph.block(id)?.string ?? "").pages.some((p) => tags.includes(p)));
  }

  async copyPrompt(): Promise<string> {
    const review = this.review ?? this.compute();
    const text = aiPrompt(review, (uid) => this.redacted(uid));
    if (await copyText(text)) this.toaster.show({ message: this.t().copied, intent: "success" });
    return text;
  }
}
