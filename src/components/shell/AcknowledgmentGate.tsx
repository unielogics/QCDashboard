"use client";

// The platform-document acknowledgment, once per team login and once more
// whenever the documents change. Rendered by AppShell instead of the app when
// /auth/me says needs_acknowledgment; the screen's content — the versions in
// force, the three documents, the person's latest row, the linked company's
// signed agreement — comes from GET /legal/acknowledgment, so the three apps
// cannot drift on substance. The click posts back exactly the versions it was
// handed and lands a legal_acceptances row with the time, IP, browser and
// versions: a click-through, the sign-up checkbox's class, not an electronic
// signature. Upgrading it to a signed instrument is a ContractType plus a
// PlatformAccessGate-style ceremony and counsel's wording.
//
// No skip for anyone. Never a trap either: an error keeps Try again and the
// sign-out control in reach.

import { useRef, useState } from "react";
import { useClerk } from "@clerk/nextjs";
import { Btn, PageHeader, Panel, StatusLine, Sub } from "@/components/ds";
import { useAcceptLegal, useAcknowledgment } from "@/hooks/useApi";
import { SIGN_IN_URL } from "@/lib/appUrl";
import { DISCLOSURE_VERSION, PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import type { AcknowledgmentRead } from "@/lib/types";

const documents = [
  ["terms", TERMS_VERSION],
  ["privacy", PRIVACY_VERSION],
  ["disclosure", DISCLOSURE_VERSION],
] as const;

// A mixed deployment can serve links to new pages while the API still
// returns older versions. Never substitute local IDs for the server's IDs.
function matchesRelease({ current, documents: links }: AcknowledgmentRead): boolean {
  return !!current && Object.keys(current).length === documents.length
    && Array.isArray(links) && links.length === documents.length
    && documents.every(([key, version]) =>
      current[`${key}_version`] === version
      && links.some((link) => link?.key === key && link.version === version
        && typeof link.url === "string" && link.url.trim() !== ""
        && typeof link.title === "string" && link.title.trim() !== ""),
    );
}

function effectiveDate(version: string): string {
  // A document version is a calendar date, independent of the viewer’s time zone.
  const d = new Date(`${version.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? version : d.toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
}
function shortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function AcknowledgmentGate() {
  const { data: response, isLoading, isFetching, error, refetch } = useAcknowledgment();
  const data = response && !error && matchesRelease(response) ? response : undefined;
  const submitting = useRef(false);
  const accept = useAcceptLegal();
  const clerk = useClerk();
  const [problem, setProblem] = useState("");

  const submit = async () => {
    if (!data || isFetching || submitting.current) return;
    submitting.current = true;
    setProblem("");
    try {
      // The tab may have stayed open across a release. Confirm the same
      // versions are still in force before recording the acknowledgment.
      const fresh = await refetch();
      if (!fresh.isSuccess || fresh.fetchStatus !== "idle" || !matchesRelease(fresh.data)) return;
      await accept.mutateAsync(fresh.data.current);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That did not save. Try again.");
    } finally {
      submitting.current = false;
    }
  };
  const signOut = async () => {
    try { await clerk.signOut({ redirectUrl: SIGN_IN_URL }); } catch { window.location.assign(SIGN_IN_URL); }
  };

  return (
    <div className="bareshell" style={{ display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 20px" }}>
      <div className="grid" style={{ width: "min(640px, 100%)" }}>
        <div>
          <PageHeader title="Before you continue" />
          {data ? (
            <Sub>
              {data.latest
                ? `The platform documents changed since you acknowledged them on ${shortDate(data.latest.created_at)}. Read the current versions, then continue.`
                : "Every Qualified Commercial login — Funding, Field Desk and Audit — works under the same company-wide platform documents. Read them once, then continue. You will only be asked again if they change."}
            </Sub>
          ) : null}
        </div>
        {isLoading ? <Panel><Sub>Loading…</Sub></Panel> : null}
        {!isLoading && !data ? (
          <Panel>
            <div className="grid g10">
              <StatusLine tone="bad">
                {response && !error
                  ? "The document versions do not match. Refresh this page or try again shortly."
                  : `The documents could not be loaded. ${error instanceof Error ? error.message : ""}`}
              </StatusLine>
              <div className="row" style={{ gap: 8 }}>
                <Btn onClick={() => { void refetch(); }} disabled={isFetching}>Try again</Btn>
                <Btn onClick={signOut}>Sign out</Btn>
              </div>
            </div>
          </Panel>
        ) : null}
        {data ? (
          <Panel>
            <div className="grid g10">
              <ul style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
                {data.documents.map((d) => (
                  <li key={d.key}>
                    <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a> — effective {effectiveDate(d.version)}
                  </li>
                ))}
              </ul>
              {data.company_agreement ? (
                <Sub>
                  Your company&apos;s agreement is on file. {data.company_agreement.company_name} signed the {data.company_agreement.title} (No. {data.company_agreement.contract_number})
                  {data.company_agreement.signed_at ? ` on ${shortDate(data.company_agreement.signed_at)}` : ""}.
                </Sub>
              ) : null}
              {problem ? <StatusLine tone="bad">{problem}</StatusLine> : null}
              <div className="row end" style={{ gap: 8 }}>
                <Btn variant="pri" onClick={submit} disabled={isFetching || accept.isPending}>
                  {accept.isPending ? "Saving…" : isFetching ? "Checking…" : "I have read them — continue"}
                </Btn>
              </div>
              <Sub>
                This records an acknowledgment — the time, your IP address, your browser and the document versions. It is not an electronic signature and no certificate is issued.
              </Sub>
            </div>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
