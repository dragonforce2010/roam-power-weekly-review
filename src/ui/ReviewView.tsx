import { Button, NonIdealState } from "@blueprintjs/core";
import React from "react";
import type { ReviewController } from "../controller";
import { openInMainWindow } from "../core/dom";
import type { Item } from "../review";

function useReview(controller: ReviewController) {
  const [, setVersion] = React.useState(0);
  React.useEffect(() => controller.subscribe(() => setVersion((v) => v + 1)), [controller]);
  return controller.review;
}

const open = (uid: string, event: React.MouseEvent) => {
  const ui = window.roamAlphaAPI?.ui;
  if (!ui) return;
  if (event.shiftKey) void ui.rightSidebar.addWindow({ window: { type: "block", "block-uid": uid } });
  else void openInMainWindow({ block: { uid } });
};

function Items({ items, empty }: { items: Item[]; empty: string }) {
  if (!items.length) return <p className="wrv-empty-line">{empty}</p>;
  return (
    <ul className="wrv-items">
      {items.slice(0, 50).map((item) => (
        <li key={item.uid}>
          <button type="button" className="wrv-item" onClick={(e) => open(item.uid, e)} title={item.pageTitle}>
            <span className="wrv-item-text">{item.text || "—"}</span>
            <span className="wrv-item-page">{item.pageTitle}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ReviewView({ controller, close }: { controller: ReviewController; close: () => void }) {
  const review = useReview(controller);
  React.useEffect(() => {
    void controller.refresh();
  }, [controller]);
  const t = controller.t();
  if (!review)
    return (
      <div className="wrv-view" data-wrv-root="view">
        {controller.failed ? <NonIdealState icon="error" title={t.failedShort} action={<Button text={t.retry} onClick={() => void controller.refresh()} />} /> : t.loading}
      </div>
    );
  const s = review.stats;
  const max = Math.max(1, ...review.perDay.map((d) => d.blocks));
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const quiet = s.blocks === 0 && !review.done.length && !review.newPages.length;
  const exists = controller.pageExists();
  return (
    <div className={`wrv-view${controller.loading ? " wrv-view--loading" : ""}`} data-wrv-root="view" aria-busy={controller.loading}>
      <header className="wrv-header">
        <h1 className="wrv-title">{t.appName}</h1>
        <span className="wrv-range">{controller.label()}</span>
        <span className="wrv-spacer" />
        <Button minimal small icon="chevron-left" aria-label={t.previous} title={t.previous} onClick={() => void controller.go(controller.offset - 1)} />
        <Button minimal small text={controller.offset === 0 ? t.thisWeek : controller.offset === -1 ? t.lastWeek : `${-controller.offset}w`} onClick={() => void controller.go(0)} />
        <Button minimal small icon="chevron-right" aria-label={t.next} title={t.next} disabled={controller.offset === 0} onClick={() => void controller.go(controller.offset + 1)} />
        <Button minimal small icon="cross" aria-label={t.close} title={t.close} onClick={close} />
      </header>

      <section className="wrv-stats">
        {(
          [
            [s.blocks, t.blocks],
            [s.words, t.words],
            [`${s.daysJournaled}/${s.days}`, t.days],
            [s.done, t.doneStat],
            [s.created, t.created],
            [s.newPages, t.newPages],
          ] as const
        ).map(([value, label]) => (
          <div className="wrv-stat" key={label}>
            <div className="wrv-stat-value">{value}</div>
            <div className="wrv-stat-label">{label}</div>
          </div>
        ))}
      </section>

      <section className="wrv-chart" aria-label={t.blocks}>
        {review.perDay.map((d) => (
          <div className="wrv-bar-col" key={d.date.getTime()} title={`${d.blocks}`}>
            <div className="wrv-bar" style={{ height: `${(d.blocks / max) * 100}%` }} />
            <div className="wrv-bar-label">{days[d.date.getDay()]}</div>
          </div>
        ))}
      </section>

      {quiet && <NonIdealState icon="moon" title={t.emptyWeek} />}

      <div className="wrv-grid">
        <section className="wrv-card">
          <h3>{t.done}</h3>
          <Items items={review.done} empty={t.emptySection} />
          <p className="wrv-note">{t.approx}</p>
        </section>
        <section className="wrv-card">
          <h3>{t.open_}</h3>
          <Items items={review.open} empty={t.emptySection} />
          {review.overdue.length > 0 && (
            <>
              <h3>{t.overdue}</h3>
              <Items items={review.overdue} empty={t.emptySection} />
            </>
          )}
        </section>
        <section className="wrv-card">
          <h3>{t.hot}</h3>
          {review.hot.length ? (
            <ol className="wrv-hot">
              {review.hot.map((h) => (
                <li key={h.title}>
                  <button type="button" className="wrv-link" onClick={() => void openInMainWindow({ page: { title: h.title } })}>
                    {h.title}
                  </button>
                  <span className="wrv-count">{h.count}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="wrv-empty-line">{t.emptySection}</p>
          )}
          <h3>{t.pages}</h3>
          {review.newPages.length ? (
            <div className="wrv-chips">
              {review.newPages.slice(0, 30).map((p) => (
                <button type="button" key={p.uid} className="wrv-chip" onClick={() => void openInMainWindow({ page: { uid: p.uid } })}>
                  {p.title}
                </button>
              ))}
            </div>
          ) : (
            <p className="wrv-empty-line">{t.emptySection}</p>
          )}
        </section>
        <section className="wrv-card">
          <h3>{t.highlights}</h3>
          <Items items={review.highlights} empty={t.emptySection} />
        </section>
      </div>

      <footer className="wrv-actions">
        <Button intent="primary" icon={exists ? "document-open" : "add"} text={exists ? t.openPage : t.create} onClick={() => void controller.createPage()} />
        <Button icon="clipboard" text={t.copyAi} onClick={() => void controller.copyPrompt()} />
      </footer>
    </div>
  );
}
