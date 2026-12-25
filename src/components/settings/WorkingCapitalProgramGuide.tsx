"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Btn, BtnLink, Callout, Input, Loading, Row, Select, Sub, Table, Td, Tr } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import styles from "./FundingProgramEditor.module.css";

type Code = { code: string; label: string };
type Preferred = { sic: string; label: string; group: string; sourceLabel: string; naics: Code[]; manualReview: boolean; reviewReason: string | null };
type Restriction = { id: string; label: string; sicExact: string[]; sicPrefixes: string[]; naicsExact: string[]; naicsCandidates: Code[]; policy: string; note: string };
type FinancingCatalog = { naicsEdition: string; preferred: Preferred[]; restrictions: Restriction[]; manualActivityFlags: string[] };
type ProcessingCatalog = {
  groups: { id: string; label: string }[];
  industries: { id: string; group: string; label: string; sic: string; naics: Code[]; processingInsight: string; reviewPrompt: string }[];
};

const url = "/admin/working-capital/";
type GuidanceRow = { label: string; guidance: string };
type ProgramGuide = {
  program_name: string; criteria_version: number; terms_version?: number | null; as_of: string | null;
  source_reference: string | null; terms_source_reference?: string | null; screening_rows: GuidanceRow[]; review_rows: GuidanceRow[];
  pricing_rows: { option: string; fee: string; discount: string }[]; pricing_disclosures: string[];
  pricing_note?: string | null; guide_note?: string | null;
};
const pageSize = 12;
type Category = "preferred" | "restrictions" | "processing";
const captions = { preferred: "Preferred financing industries", restrictions: "Restricted and conditional activities", processing: "Merchant processing opportunities" };
const policyLabels: Record<string, string> = { restricted: "Restricted", no_exceptions: "No exceptions", case_review: "Case review", conditional: "Conditional" };
function showCodes(codes: Code[]) { return codes.map((entry) => entry.code + " " + entry.label).join(" · "); }

export function WorkingCapitalProgramGuide({ inDesk = false, profileId, publication }: { inDesk?: boolean; profileId?: string; publication?: string }) {
  const api = useAuthedApi();
  const { data: staff, authScope } = useCurrentUser();
  const allowed = staff?.role === "super_admin" || staff?.role === "loan_exec";
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("preferred");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const profileQuery = profileId ? "?profile_id=" + encodeURIComponent(profileId) : "";
  const guide = useQuery({
    queryKey: ["working-capital-program-guide", authScope, profileId, publication], enabled: allowed, retry: false,
    queryFn: ({ signal }) => api<ProgramGuide>(url + "program-guide" + profileQuery, { signal }),
  });
  const financing = useQuery({
    queryKey: ["working-capital-financing-industries", authScope, profileId], enabled: allowed && open && category !== "processing",
    queryFn: () => api<FinancingCatalog>(url + "financing-industries" + profileQuery),
  });
  const processing = useQuery({
    queryKey: ["working-capital-processing-industries", authScope, profileId], enabled: allowed && open && category === "processing",
    queryFn: () => api<ProcessingCatalog>(url + "industries" + profileQuery),
  });
  const query = category === "processing" ? processing : financing;
  const rows = category === "processing" ? (processing.data?.industries ?? []).map((item) => ({
    key: item.id, name: item.label, sic: item.sic, prefixes: [] as string[], codes: showCodes(item.naics),
    detail: [processing.data?.groups.find((group) => group.id === item.group)?.label, item.processingInsight, item.reviewPrompt].filter(Boolean).join(" · "),
  })) : category === "restrictions" ? (financing.data?.restrictions ?? []).map((item) => ({
    key: item.id, name: item.label, sic: [...item.sicExact, ...item.sicPrefixes.map((prefix) => prefix.padEnd(4, "x"))].join(", "), prefixes: item.sicPrefixes,
    codes: [item.naicsExact.join(", "), item.naicsCandidates.length && "Confirm activity for " + showCodes(item.naicsCandidates)].filter(Boolean).join(" · "),
    detail: [policyLabels[item.policy] || item.policy, item.note].filter(Boolean).join(" · "),
  })) : (financing.data?.preferred ?? []).map((item) => ({
    key: item.sic, name: item.label, sic: item.sic, prefixes: [] as string[], codes: showCodes(item.naics),
    detail: item.manualReview ? [item.sourceLabel, item.reviewReason || "Verify source classification"].filter(Boolean).join(" · ") : item.group + " · Preferred activity",
  }));
  const needle = search.trim().toLowerCase();
  const matches = rows.filter((row) => {
    if (/^\d{4}$/.test(needle)) return row.sic.split(", ").includes(needle) || row.prefixes.some((prefix) => needle.startsWith(prefix));
    return [row.name, row.sic, row.codes, row.detail].join(" ").toLowerCase().includes(needle);
  });
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const first = currentPage * pageSize;

  if (!allowed) return null;
  const published = guide.isSuccess ? guide.data : undefined;
  return <section className={styles.stack} aria-label="Working capital origination guide">
    <div className="funding-program-section-head"><div><h3>Working capital origination guide</h3>
      {published && <p>{published.program_name} · {profileId ? "File criteria" : "Published criteria"} v{published.criteria_version}</p>}</div></div>
    {guide.isLoading && <Loading>Loading published guidance…</Loading>}
    {guide.isError && <Callout tone="warn">{guide.error instanceof ApiError && guide.error.status === 404
      ? "Published criteria are unavailable for this selection." : "The program guide could not be loaded."} <Btn size="sm" onClick={() => void guide.refetch()}>Retry guide</Btn></Callout>}
    {published && <>
      {published.source_reference && <Sub>{published.source_reference}</Sub>}
      {published.screening_rows.length > 0 && <Table keyboardScroll caption="Published screening criteria" cols={[{ label: "Screening item" }, { label: "Active rule" }]}>
        {published.screening_rows.map((item, index) => <Tr key={index}><Td>{item.label}</Td><Td>{item.guidance}</Td></Tr>)}
      </Table>}
      {published.review_rows.length > 0 && <details className={styles.details}><summary>Underwriting and document instructions</summary>
        <Table keyboardScroll caption="Instructions from the selected criteria version" cols={[{ label: "Review item" }, { label: "Instructions" }]}>
          {published.review_rows.map((item, index) => <Tr key={index}><Td>{item.label}</Td><Td>{item.guidance}</Td></Tr>)}
        </Table>
      </details>}
      {published.guide_note && <Sub>{published.guide_note}</Sub>}
      <details className={styles.details}><summary>Origination fees and early payoff</summary>
        <div className={styles.stack}>
          {published.terms_version != null && <Sub>Published commercial terms v{published.terms_version}</Sub>}
          {published.as_of && <Sub>Terms effective {published.as_of}</Sub>}
          {published.terms_source_reference && <Sub>{published.terms_source_reference}</Sub>}
          {published.pricing_rows.length > 0 && <Table keyboardScroll caption="Published origination and prepayment options" cols={[{ label: "Option" }, { label: "Origination fee" }, { label: "Early payoff discount" }]}>
            {published.pricing_rows.map((item, index) => <Tr key={index}><Td>{item.option}</Td><Td>{item.fee}</Td><Td>{item.discount}</Td></Tr>)}
          </Table>}
          {published.pricing_disclosures.length > 0 && <ul>{published.pricing_disclosures.map((entry, index) => <li key={index}>{entry}</li>)}</ul>}
          {published.pricing_note && <Sub>{published.pricing_note}</Sub>}
          {!published.pricing_rows.length && !published.pricing_disclosures.length && !published.pricing_note && <Sub>No commercial terms are published.</Sub>}
        </div>
      </details>
    </>}
    {!inDesk && <Row><BtnLink href="/pipeline?working_capital=reviews">View working capital in Pipeline</BtnLink></Row>}
    <details className={styles.details} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}><summary>Industry codes and review guidance</summary>
      {open && <div className={styles.stack}>
        <Sub>Use the merchant’s primary activity to verify its four-digit SIC and six-digit NAICS. A financing preference supports screening. A processing opportunity identifies card-volume questions. Check restrictions and outstanding facts before recording a disposition.</Sub>
        <Select aria-label="Industry list" value={category} onChange={(event) => { setCategory(event.target.value as Category); setPage(0); }}>{Object.entries(captions).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</Select>
        <Input aria-label="Search industry names and codes" placeholder="Search activity, SIC or NAICS" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} />
        {query.isLoading && <Loading>Loading industry guidance…</Loading>}
        {query.isError && <Callout tone="warn">Industry guidance could not be loaded. <Btn size="sm" onClick={() => void query.refetch()}>Retry</Btn></Callout>}
        {query.isSuccess && (matches.length ? <>
          <Table keyboardScroll caption={captions[category]} cols={[{ label: "Business activity" }, { label: "Source SIC" }, { label: "2022 NAICS" }, { label: "Review guidance" }]}>
            {matches.slice(first, first + pageSize).map((row) => <Tr key={row.key}><Td><strong>{row.name}</strong></Td><Td>{row.sic || "Activity review"}</Td><Td>{row.codes || "Confirm activity"}</Td><Td>{row.detail}</Td></Tr>)}
          </Table>
          <Row><Btn size="sm" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</Btn><Sub>{first + 1}–{Math.min(first + pageSize, matches.length)} of {matches.length}</Sub><Btn size="sm" disabled={currentPage + 1 >= pages} onClick={() => setPage(currentPage + 1)}>Next</Btn></Row>
        </> : <Sub>No matching entries. Confirm the activity against the other industry lists.</Sub>)}
      </div>}
    </details>
  </section>;
}
