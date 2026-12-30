import { addDays, isoDate, startOfDay } from "./core/dates";
import { copyText, openInMainWindow } from "./core/dom";
import type { Graph } from "./core/graph";
import { fill } from "./core/i18n";
import type { SettingsStore } from "./core/settings-store";
import type { Toaster } from "./core/toast";
import { aiPrompt, buildReview, createReviewPage, reviewOutline, reviewTitle, weekRange, writtenPage, type Range, type Review, type ReviewData, type ReviewOptions } from "./review";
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
  failed = false;
  private pending: Promise<Review> | null = null;
  private creating: Promise<string | null> | null = null;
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

  private titleOf(review: Review): string {
    return reviewTitle(review.range, this.options());
  }

  title(): string {
    return this.review ? this.titleOf(this.review) : "";
  }

  pageExists(): boolean {
    return !!this.review && writtenPage(this.graph, this.title()) !== null;
  }

  /** The review of any range; the dashboard keeps its own. */
  build(range: Range): Promise<Review> {
    return buildReview(this.graph, this.data, range, this.options());
  }

  currentWeek(): Range {
    const options = this.options();
    return weekRange(options.today, options.weekStart);
  }

  /** Reads the week at `offset` for the dashboard. A newer call wins over a slower older one. */
  compute(): Promise<Review> {
    const options = this.options();
    const pending = this.build(weekRange(options.today, options.weekStart, this.offset));
    this.pending = pending;
    this.failed = false;
    this.emit();
    const settle = (update: () => void) => {
      if (this.pending !== pending) return;
      this.pending = null;
      update();
      this.emit();
    };
    return pending.then(
      (review) => {
        settle(() => (this.review = review));
        return review;
      },
      (error: unknown) => {
        settle(() => (this.failed = true));
        throw error;
      },
    );
  }

  get loading(): boolean {
    return this.pending !== null;
  }

  /** `compute()` for the UI: a failure becomes a message and null. */
  async refresh(): Promise<Review | null> {
    try {
      return await this.compute();
    } catch (error) {
      this.toaster.show({ message: fill(this.t().failed, { error: error instanceof Error ? error.message : String(error) }), intent: "danger" });
      return null;
    }
  }

  go(offset: number): Promise<Review | null> {
    this.offset = Math.min(0, offset);
    return this.refresh();
  }

  label(range: Range | undefined = this.review?.range): string {
    return range ? `${isoDate(range.start)} – ${isoDate(addDays(range.end, -1))}` : "";
  }

  /** Creates or opens the review page. A second call while the first is still writing joins it. */
  createPage(): Promise<string | null> {
    this.creating ??= this.writePage().finally(() => (this.creating = null));
    return this.creating;
  }

  private async writePage(): Promise<string | null> {
    const review = await this.refresh();
    if (!review) return null;
    const title = this.titleOf(review);
    const prompts = this.store.get("prompts").split("\n");
    let page: { uid: string; created: boolean };
    try {
      page = await createReviewPage(this.graph, title, reviewOutline(review, prompts, this.options()));
    } catch (error) {
      this.toaster.show({ message: fill(this.t().writeFailed, { error: error instanceof Error ? error.message : String(error) }), intent: "danger", timeoutMs: 10_000 });
      return null;
    }
    const { uid, created } = page;
    if (created) this.toaster.show({ message: fill(this.t().createdToast, { title }), intent: "success" });
    await openInMainWindow({ page: { uid } });
    this.emit();
    return uid;
  }

  async copyPrompt(): Promise<string | null> {
    // Read again: tags or redaction settings may have changed since the week was shown.
    const review = await this.refresh();
    if (!review) return null;
    const text = aiPrompt(review);
    if (await copyText(text)) this.toaster.show({ message: this.t().copied, intent: "success" });
    return text;
  }
}
