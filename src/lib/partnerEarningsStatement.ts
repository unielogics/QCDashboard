import type { PartnerEarnings } from "./partnerWorkspace";

const PAGE_SIZE = 100;
const CHANGED = "Earnings changed while the statement was being prepared. Nothing was downloaded. Refresh and try again.";

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}

/** Collect every authorized page before producing any downloadable content. */
export async function loadPartnerEarningsStatement(read: (path: string) => Promise<PartnerEarnings>): Promise<PartnerEarnings> {
  let first: PartnerEarnings | null = null, header = "", offset = 0;
  const items: PartnerEarnings["items"] = [], seen = new Set<string>();
  while (true) {
    const page = await read(`/partner-workspace/earnings/statement?offset=${offset}&limit=${PAGE_SIZE}`);
    if (!Number.isSafeInteger(page.total) || page.total < 0 || page.offset !== offset || !Array.isArray(page.items) || !page.summary || !Array.isArray(page.agreements) || page.items.length > PAGE_SIZE) throw new Error(CHANGED);
    const nextHeader = stableJson({ total: page.total, summary: page.summary, agreements: page.agreements });
    if (!first) { first = page; header = nextHeader; }
    else if (header !== nextHeader) throw new Error(CHANGED);
    if (page.items.length > first.total - offset || !page.items.length && offset < first.total) throw new Error(CHANGED);
    for (const item of page.items) {
      if (!item.intake_id || seen.has(item.intake_id)) throw new Error(CHANGED);
      seen.add(item.intake_id); items.push(item);
    }
    offset += page.items.length;
    if (offset === first.total) return { ...first, items, offset: 0, limit: items.length };
  }
}
