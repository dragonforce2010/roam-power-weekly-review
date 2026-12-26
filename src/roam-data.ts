/**
 * ReviewData over Roam's Datalog. Time bounds are numbers inlined into the query (no
 * reliance on :in argument passing). Only async queries: a sync one freezes the app on a big graph.
 */
import type { PageInfo } from "./core/graph";
import { completionDate, tagsPage, type BlockLite, type ReviewData } from "./review";

type Row = [string, string, string, string, number, number];

const BLOCK_FIELDS = "?u ?s ?pu ?pt ?ct ?et";
const BLOCK_WHERE = "[?b :block/string ?s] [?b :block/uid ?u] [?b :block/page ?p] [?p :block/uid ?pu] [?p :node/title ?pt] [(get-else $ ?b :create/time 0) ?ct] [(get-else $ ?b :edit/time 0) ?et]";

async function q<T>(query: string): Promise<T[]> {
  return ((await window.roamAlphaAPI?.data.async.q(query)) ?? []) as T[];
}

const toBlock = ([uid, string, pageUid, pageTitle, createTime, editTime]: Row): BlockLite => ({ uid, string, pageUid, pageTitle, createTime, editTime });

const tagPage = (tags: string[]) => `[?t :node/title ?tt] [(contains? #{${[...new Set(tags)].map((tag) => JSON.stringify(tag)).join(" ")}} ?tt)]`;
/** Blocks and pages that reference one of `tags`, bound to ?x. */
const tagged = (tags: string[]) => `${tagPage(tags)} [?x :block/refs ?t]`;

export function roamData(): ReviewData {
  return {
    async blocksTouchedBetween(start, end) {
      const s = Math.floor(start);
      const e = Math.floor(end);
      const within = (attribute: string) => q<Row>(`[:find ${BLOCK_FIELDS} :where [?b ${attribute} ?x] [(>= ?x ${s})] [(< ?x ${e})] ${BLOCK_WHERE}]`);
      // Creating a block sets its edit time too, so while the range is still running one scan finds both.
      const rows = await Promise.all([within(":edit/time"), ...(e > Date.now() ? [] : [within(":create/time")])]);
      return [...new Map(rows.flat().map((row) => [row[0], toBlock(row)])).values()];
    },
    async taskBlocks(since) {
      const [todo, done] = await Promise.all([
        q<Row>(`[:find ${BLOCK_FIELDS} :where [?t :node/title "TODO"] [?b :block/refs ?t] ${BLOCK_WHERE}]`),
        q<Row>(`[:find ${BLOCK_FIELDS} :where [?t :node/title "DONE"] [?b :block/refs ?t] [?b :edit/time ?x] [(>= ?x ${Math.floor(since)})] ${BLOCK_WHERE}]`),
      ]);
      return [...new Map([...todo, ...done].map((row) => [row[0], toBlock(row)])).values()];
    },
    async privateUids(tags) {
      if (!tags.length) return new Set();
      const [direct, nested, topLevel, tagPages] = await Promise.all([
        q<[string]>(`[:find ?u :where ${tagged(tags)} [?x :block/uid ?u]]`),
        q<[string]>(`[:find ?u :where ${tagged(tags)} [?b :block/parents ?x] [?b :block/uid ?u]]`),
        q<[string, string]>(`[:find ?pu ?s :where ${tagged(tags)} [?x :block/string ?s] [?p :block/children ?x] [?p :node/title] [?p :block/uid ?pu]]`),
        q<[string]>(`[:find ?u :where ${tagPage(tags)} [?t :block/uid ?u]]`),
      ]);
      return new Set([...direct, ...nested, ...topLevel.filter(([, text]) => tagsPage(text, tags)), ...tagPages].map(([uid]) => uid));
    },
    async pagesCreatedBetween(start, end): Promise<PageInfo[]> {
      const rows = await q<[string, string, number]>(`[:find ?u ?t ?c :where [?p :node/title ?t] [?p :block/uid ?u] [?p :create/time ?c] [(>= ?c ${Math.floor(start)})] [(< ?c ${Math.floor(end)})]]`);
      return rows.map(([uid, title, createTime]) => ({ uid, title, createTime, editTime: createTime }));
    },
    completionDate,
  };
}
