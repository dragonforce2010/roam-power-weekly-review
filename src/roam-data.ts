/**
 * ReviewData over Roam's Datalog. Time bounds are numbers inlined into the query (no
 * reliance on :in argument passing); async q keeps the UI responsive on big graphs.
 */
import type { PageInfo } from "./core/graph";
import { completionDate, type BlockLite, type ReviewData } from "./review";

type Row = [string, string, string, string, number, number];

const BLOCK_FIELDS = "?u ?s ?pu ?pt ?ct ?et";
const BLOCK_WHERE = "[?b :block/string ?s] [?b :block/uid ?u] [?b :block/page ?p] [?p :block/uid ?pu] [?p :node/title ?pt] [(get-else $ ?b :create/time 0) ?ct] [(get-else $ ?b :edit/time 0) ?et]";

function q(query: string): unknown[] {
  return (window.roamAlphaAPI?.q(query) ?? []) as unknown[];
}

const toBlock = ([uid, string, pageUid, pageTitle, createTime, editTime]: Row): BlockLite => ({ uid, string, pageUid, pageTitle, createTime, editTime });

export function roamData(): ReviewData {
  return {
    blocksTouchedBetween(start, end) {
      const s = Math.floor(start);
      const e = Math.floor(end);
      const created = q(`[:find ${BLOCK_FIELDS} :where [?b :create/time ?c] [(>= ?c ${s})] [(< ?c ${e})] ${BLOCK_WHERE}]`) as Row[];
      const edited = q(`[:find ${BLOCK_FIELDS} :where [?b :edit/time ?x] [(>= ?x ${s})] [(< ?x ${e})] ${BLOCK_WHERE}]`) as Row[];
      const byUid = new Map<string, BlockLite>();
      for (const row of [...created, ...edited]) byUid.set(row[0], toBlock(row));
      return [...byUid.values()];
    },
    taskBlocks() {
      const rows = q(`[:find ${BLOCK_FIELDS} :where [?t :node/title ?tt] [(contains? #{"TODO" "DONE"} ?tt)] [?b :block/refs ?t] ${BLOCK_WHERE}]`) as Row[];
      return rows.map(toBlock);
    },
    pagesCreatedBetween(start, end): PageInfo[] {
      const rows = q(`[:find ?u ?t ?c :where [?p :node/title ?t] [?p :block/uid ?u] [?p :create/time ?c] [(>= ?c ${Math.floor(start)})] [(< ?c ${Math.floor(end)})]]`) as [string, string, number][];
      return rows.map(([uid, title, createTime]) => ({ uid, title, createTime, editTime: createTime }));
    },
    completionDate,
  };
}
