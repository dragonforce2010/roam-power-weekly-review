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
      "{{[[DONE]]}} Get the demo done [[November 2nd, 2026]]",
      "Clinic visit about [[Knee Pain]] #private",
      ["{{[[TODO]]}} Call the clinic back"],
    ],
  });
  const u = demo.uids;
  // Every block of a page tagged through an attribute is private (Depot #1582).
  await H.demoPage(page, { title: "Weekly Review Private Demo", plugin: "Weekly Review", demo: "a private page", blocks: ["Tags:: #private", "{{[[TODO]]}} Ask for a raise"] });
  await page.waitForTimeout(500);
  const review = await page.evaluate(async (api) => {
    const r = await window[api].compute();
    return { stats: r.stats, done: r.done.map((d) => d.uid), open: r.open.map((d) => d.uid), hot: r.hot, highlights: r.highlights.map((h) => h.uid), title: window[api].title() };
  }, API);
  c.check("Datalog reads this week's blocks (stats > 0)", review.stats.blocks >= 5, review.stats);
  c.check("a DONE task edited this week is listed as done", review.done.includes(u["{{[[DONE]]}} Ship the Nimbus beta to 200 testers [[Nimbus]]"]));
  c.check("a DONE task with an older completion date is not (AC-6)", !review.done.includes(u["{{[[DONE]]}} Record the onboarding video completed:: [[November 2nd, 2026]]"]));
  c.check("the new TODO is listed as still open", review.open.includes(u["{{[[TODO]]}} Write the pricing FAQ [[Nimbus]]"]));
  c.check("Nimbus is a hot topic; TODO/DONE are not (AC-7)", review.hot.some((h) => h.title === "Nimbus" && h.count >= 4) && !review.hot.some((h) => ["TODO", "DONE"].includes(h.title)), review.hot);
  c.check("the ^^highlight^^ is collected", review.highlights.includes(u["^^Users want offline mode more than themes^^ [[Nimbus]]"]));

  c.check("the plain word done is not a completion date (Depot #1582)", review.done.includes(u["{{[[DONE]]}} Get the demo done [[November 2nd, 2026]]"]));
  c.check("topics only private blocks mention are left out (Depot #1582)", !review.hot.some((h) => h.title === "Knee Pain"), review.hot);

  const call = (args) => page.evaluate(async ([tool, args]) => {
    try {
      const out = await window.roamAlphaAPI.data.ai.callExtensionTool({ tool, args });
      return typeof out === "string" ? out : JSON.stringify(out);
    } catch (error) {
      return `ERROR ${error?.message ?? error}`;
    }
  }, [`${H.devId(SLUG)}/get_weekly_review`, args]);
  const current = await call({});
  c.check("the AI tool redacts private blocks, their children, private pages and their titles (Depot #1582)", current.includes("[redacted]") && current.includes("pricing FAQ") && !/clinic|Knee Pain|raise|Private Demo/i.test(current), current.slice(0, 600));
  const tooLong = await call({ start: "2000-01-01", end: "2026-12-01" });
  c.check("the AI tool refuses a range longer than 31 days (Depot #1582)", /31 days/.test(tooLong), tooLong.slice(0, 200));
  await page.evaluate((api) => window[api].go(-2), API);
  const asked = await call({ start: "2026-11-30", end: "2026-12-07" });
  const again = await call({});
  const range = (text) => /20\d\d-\d\d-\d\d – 20\d\d-\d\d-\d\d/.exec(text)?.[0];
  c.check("the AI tool reports the range it was asked for, and defaults to this week (Depot #1582)", range(asked) === "2026-11-30 – 2026-12-06" && range(again) === range(current), [range(asked), range(again), range(current)]);
  await page.evaluate((api) => window[api].go(0), API);

  await page.evaluate((api) => window[api].open(), API);
  const shown = await H.waitFor(page, () => !!document.querySelector(".wrv-view .wrv-stat-value") && document.querySelectorAll(".wrv-bar").length === 7, undefined, 10000);
  c.check("the dashboard opens in the main window with stats and a 7-day chart", shown);
  await H.waitFor(page, () => !document.querySelector(".wrv-view--loading"), undefined, 10000);
  const dark = await page.evaluate(() => {
    document.body.classList.add("bp3-dark");
    const color = (s) => getComputedStyle(document.querySelector(s)).color;
    const out = [color(".wrv-view .wrv-item"), color(".wrv-view"), color(".wrv-view .wrv-link")];
    document.body.classList.remove("bp3-dark");
    return out;
  });
  c.check("on a dark theme the items use the dashboard's text colour (unreadable before)", dark[0] === dark[1] && dark[2] === "rgb(138, 187, 255)", dark);
  if (mediaDir) await H.lightAndDark(page, `${mediaDir}/e2e-dashboard`);

  // Depot PR #1582, follow-up: a full week ran out of the window and could not be scrolled.
  const footer = () => page.evaluate(() => {
    const box = document.querySelector(".wrv-actions").getBoundingClientRect();
    const main = document.querySelector(".roam-body-main").getBoundingClientRect();
    return { bottom: Math.round(box.bottom), window: window.innerHeight, content: document.querySelector(".wrv-view").scrollHeight, visible: Math.round(main.height), x: main.left + main.width / 2, y: main.top + main.height / 2 };
  });
  const top = await footer();
  await page.mouse.move(top.x, top.y);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 400);
  await page.waitForTimeout(600);
  const bottom = await footer();
  c.check("the mouse wheel reaches the end of a dashboard taller than the window (Depot #1582)", top.content > top.visible && top.bottom > top.window && bottom.bottom <= bottom.window, { top, bottom });
  if (mediaDir) await H.lightAndDark(page, `${mediaDir}/e2e-dashboard-end`);

  const title = review.title;
  const existed = await page.evaluate((t) => !!window.roamAlphaAPI.pull("[:block/uid]", [":node/title", t]), title);
  // Two quick clicks on the real button (Depot #1582).
  await page.evaluate(() => {
    const button = document.querySelector(".wrv-actions .bp3-intent-primary");
    button.click();
    button.click();
  });
  await page.waitForTimeout(2500);
  const pageTree = await page.evaluate((t) => {
    const p = window.roamAlphaAPI.pull("[:block/uid {:block/children [:block/string :block/order {:block/children [:block/string]}]}]", [":node/title", t]);
    return (p?.[":block/children"] ?? []).sort((a, b) => a[":block/order"] - b[":block/order"]).map((b) => [b[":block/string"], (b[":block/children"] ?? []).map((k) => k[":block/string"])]);
  }, title);
  const headers = pageTree.filter(([s]) => s.startsWith("#[[Weekly Review]]")).length;
  c.check("a double click writes the page once (Depot #1582)", headers === 1, { existed, headers });
  const doneSection = pageTree.find(([s]) => s === "✅ Done");
  c.check(existed ? "an existing review page is opened, not rewritten (AC-4)" : "creates the review page with a #[[Weekly Review]] header", existed || (pageTree[0]?.[0] ?? "").startsWith("#[[Weekly Review]]"), pageTree.slice(0, 2));
  c.check("done items are block references, not copies (AC-3)", existed || (doneSection && doneSection[1].includes(`((${u["{{[[DONE]]}} Ship the Nimbus beta to 200 testers [[Nimbus]]"]}))`)), doneSection);
  const refRendered = await H.waitFor(page, () => !!document.querySelector(".roam-article .rm-block-ref"), undefined, 8000);
  c.check("Roam renders the references on the review page", refRendered);
  if (mediaDir) await page.screenshot({ path: `${mediaDir}/e2e-review-page.png` });

  // Depot PR #1582, follow-up: an empty page is filled; a failed write is reported and leaves nothing.
  const past = await page.evaluate(async (api) => (await window[api].go(-6), window[api].title()), API);
  const pageOf = (t) => page.evaluate((t) => {
    const p = window.roamAlphaAPI.pull("[:block/uid {:block/children [:block/string :block/order]}]", [":node/title", t]);
    return p ? (p[":block/children"] ?? []).sort((a, b) => a[":block/order"] - b[":block/order"]).map((b) => b[":block/string"]) : null;
  }, t);
  const removePast = () => page.evaluate(async (t) => {
    const uid = window.roamAlphaAPI.pull("[:block/uid]", [":node/title", t])?.[":block/uid"];
    if (uid) await window.roamAlphaAPI.data.page.delete({ page: { uid } });
  }, past);
  await removePast();
  await page.evaluate((title) => window.roamAlphaAPI.data.page.create({ page: { title } }), past);
  const failure = await page.evaluate(async (api) => {
    const block = window.roamAlphaAPI.data.block;
    const create = block.create;
    let calls = 0;
    try {
      block.create = (...args) => (++calls === 4 ? Promise.reject(new Error("simulated failure")) : create(...args));
      const uid = await window[api].createPage();
      return { uid, calls, toast: document.querySelector(".wrv-toast")?.textContent ?? "" };
    } finally {
      block.create = create;
    }
  }, API);
  await page.waitForTimeout(800);
  const leftover = await pageOf(past);
  c.check("a failed write is reported and leaves the page empty (Depot #1582)", failure.uid === null && failure.calls === 4 && /simulated failure/.test(failure.toast) && leftover.length === 0, { failure, leftover });
  await page.evaluate((api) => window[api].createPage(), API);
  await page.waitForTimeout(1200);
  const filled = await pageOf(past);
  c.check("a review page that exists but is empty is filled (Depot #1582)", filled[0]?.startsWith("#[[Weekly Review]]") && filled.length > 3, filled);
  await page.evaluate(() => window.roamAlphaAPI.ui.mainWindow.openDailyNotes?.());
  await removePast();
  await page.evaluate((api) => window[api].go(0), API);

  // The reflection prompts are saved by closing the settings.
  const area = ".rm-modal-dialog--settings textarea";
  const editPrompts = async (change) => {
    await page.evaluate((id) => window.roamAlphaAPI.depot.openSettings({ id }), H.devId(SLUG));
    await page.waitForFunction((sel) => !!document.querySelector(sel), area, { timeout: 10000 });
    await H.clickStable(page, area, "reflection prompts");
    const value = await page.evaluate((sel) => document.querySelector(sel).value, area);
    await change(value);
    await page.waitForTimeout(200);
    await H.clickStable(page, ".rm-modal-dialog--settings .bp3-icon-cross", "close settings");
    await page.waitForFunction(() => !document.querySelector(".rm-modal-dialog--settings"), undefined, { timeout: 10000 });
    await page.waitForTimeout(500);
    return value;
  };
  const replace = async (text) => {
    await page.evaluate((sel) => document.querySelector(sel).select(), area);
    await page.keyboard.insertText(text);
  };
  const original = await editPrompts(() => replace("What did I learn?"));
  const kept = await editPrompts(() => replace(original));
  c.check("the reflection prompts are saved by closing the settings (Depot #1582)", kept === "What did I learn?" && original !== kept, { original, kept });

  const guidelines = await page.evaluate(async () => JSON.stringify(await window.roamAlphaAPI.data.ai.getGraphGuidelines()).slice(0, 20000));
  c.check("AI tool get_weekly_review is advertised to agents", guidelines.includes("get_weekly_review"));

  await H.teardownChecks(page, c, { slug: SLUG, prefix: PREFIX, apiName: API, expectedRoots: 0 });
}
