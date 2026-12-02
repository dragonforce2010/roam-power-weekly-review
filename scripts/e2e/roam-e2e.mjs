// Real-Roam E2E for Weekly Review (run: scripts/e2e/run.sh weekly-review). TEST graph only.
const SLUG = "weekly-review";
const PREFIX = "wrv";
const API = "roamWeeklyReview";

export async function run({ page, c, H, mediaDir }) {
  await H.openGraph(page);
  await H.lifecycleChecks(page, c, { slug: SLUG, prefix: PREFIX, apiName: API, expectedRoots: 0 });

  const demo = await H.demoPage(page, {
    title: "Weekly Review Demo",
    plugin: "Weekly Review",
    demo: "a week summarised",
    blocks: [
      "{{[[DONE]]}} Ship the Nimbus beta to 200 testers [[Nimbus]]",
      "{{[[DONE]]}} Record the onboarding video completed:: [[November 2nd, 2026]]",
      "{{[[TODO]]}} Write the pricing FAQ [[Nimbus]]",
      "^^Users want offline mode more than themes^^ [[Nimbus]]",
      "Planning notes for [[Nimbus]] and [[Pricing]]",
    ],
  });
  const u = demo.uids;
  const review = await page.evaluate((api) => {
    const r = window[api].compute();
    return { stats: r.stats, done: r.done.map((d) => d.uid), open: r.open.map((d) => d.uid), hot: r.hot, highlights: r.highlights.map((h) => h.uid), title: window[api].title() };
  }, API);
  c.check("Datalog reads this week's blocks (stats > 0)", review.stats.blocks >= 5, review.stats);
  c.check("a DONE task edited this week is listed as done", review.done.includes(u["{{[[DONE]]}} Ship the Nimbus beta to 200 testers [[Nimbus]]"]));
  c.check("a DONE task with an older completion date is not (AC-6)", !review.done.includes(u["{{[[DONE]]}} Record the onboarding video completed:: [[November 2nd, 2026]]"]));
  c.check("the new TODO is listed as still open", review.open.includes(u["{{[[TODO]]}} Write the pricing FAQ [[Nimbus]]"]));
  c.check("Nimbus is a hot topic; TODO/DONE are not (AC-7)", review.hot.some((h) => h.title === "Nimbus" && h.count >= 4) && !review.hot.some((h) => ["TODO", "DONE"].includes(h.title)), review.hot);
  c.check("the ^^highlight^^ is collected", review.highlights.includes(u["^^Users want offline mode more than themes^^ [[Nimbus]]"]));

  await page.evaluate((api) => window[api].open(), API);
  const shown = await H.waitFor(page, () => !!document.querySelector(".wrv-view .wrv-stat-value") && document.querySelectorAll(".wrv-bar").length === 7, undefined, 10000);
  c.check("the dashboard opens in the main window with stats and a 7-day chart", shown);
  if (mediaDir) await page.screenshot({ path: `${mediaDir}/e2e-dashboard.png` });

  const title = review.title;
  const existed = await page.evaluate((t) => !!window.roamAlphaAPI.pull("[:block/uid]", [":node/title", t]), title);
  await page.evaluate((api) => window[api].createPage(), API);
  await page.waitForTimeout(2500);
  const pageTree = await page.evaluate((t) => {
    const p = window.roamAlphaAPI.pull("[:block/uid {:block/children [:block/string :block/order {:block/children [:block/string]}]}]", [":node/title", t]);
    return (p?.[":block/children"] ?? []).sort((a, b) => a[":block/order"] - b[":block/order"]).map((b) => [b[":block/string"], (b[":block/children"] ?? []).map((k) => k[":block/string"])]);
  }, title);
  const doneSection = pageTree.find(([s]) => s === "✅ Done");
  c.check(existed ? "an existing review page is opened, not rewritten (AC-4)" : "creates the review page with a #[[Weekly Review]] header", existed || (pageTree[0]?.[0] ?? "").startsWith("#[[Weekly Review]]"), pageTree.slice(0, 2));
  c.check("done items are block references, not copies (AC-3)", existed || (doneSection && doneSection[1].includes(`((${u["{{[[DONE]]}} Ship the Nimbus beta to 200 testers [[Nimbus]]"]}))`)), doneSection);
  const refRendered = await H.waitFor(page, () => !!document.querySelector(".roam-article .rm-block-ref"), undefined, 8000);
  c.check("Roam renders the references on the review page", refRendered);
  if (mediaDir) await page.screenshot({ path: `${mediaDir}/e2e-review-page.png` });

  const guidelines = await page.evaluate(async () => JSON.stringify(await window.roamAlphaAPI.data.ai.getGraphGuidelines()).slice(0, 20000));
  c.check("AI tool get_weekly_review is advertised to agents", guidelines.includes("get_weekly_review"));

  await H.teardownChecks(page, c, { slug: SLUG, prefix: PREFIX, apiName: API, expectedRoots: 0 });
}
