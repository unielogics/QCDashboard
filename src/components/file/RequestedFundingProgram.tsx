import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import styles from "./RequestedFundingProgram.module.css";

type ProgramSnapshot = {
  program_key: string; name: string; requested_amount: number | null; terms_version: number | null;
  minimum_amount: number | null; maximum_amount: number | null;
  minimum_term_months: number | null; maximum_term_months: number | null;
  amount_status: "within_published_range" | "outside_published_range";
};
export type IntakeProgramReview = {
  intake_id: string;
  requested_funding_program: ProgramSnapshot;
  small_business_loan_facts: { sic_code?: string | null; naics_code?: string | null; industry_description?: string | null };
};

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 2 });

function range(low: number | null, high: number | null, format: (amount: number) => string): string {
  if (low !== null && high !== null) return low === high ? format(low) : `${format(low)} – ${format(high)}`;
  if (high !== null) return `Up to ${format(high)}`;
  if (low !== null) return `From ${format(low)}`;
  return "";
}

export function RequestedFundingProgram({ intakeId, actorId, canOpenCatalog }: { intakeId: string; actorId: string; canOpenCatalog: boolean }) {
  const call = useAuthedApi();
  const query = useQuery({
    queryKey: ["small-business-loan-intake", actorId, intakeId],
    queryFn: () => call<IntakeProgramReview>(`/admin/small-business-loans/reviews/${encodeURIComponent(intakeId)}`),
    retry: false,
  });
  if (query.isError) {
    if (query.error instanceof ApiError && [401, 403, 404].includes(query.error.status)) return null;
    return <div className="sub" role="alert">Requested program could not be loaded. <button type="button" className="linky" onClick={() => void query.refetch()}>Try again</button></div>;
  }
  if (!query.data || query.data.intake_id !== intakeId) return null;
  return <RequestedFundingProgramDetails review={query.data} canOpenCatalog={canOpenCatalog} />;
}

export function RequestedFundingProgramDetails({ review, canOpenCatalog }: { review: IntakeProgramReview; canOpenCatalog: boolean }) {
  const request = review.requested_funding_program;
  const facts = review.small_business_loan_facts;
  const publishedAmount = range(request.minimum_amount, request.maximum_amount, currency.format);
  const publishedTerm = range(request.minimum_term_months, request.maximum_term_months, String);
  const outside = request.amount_status === "outside_published_range";
  const sic = facts.sic_code, naics = facts.naics_code;
  const classifications = [sic && `SIC ${sic}`, naics && `NAICS ${naics}`].filter(Boolean).join(" · ");
  const data = [
    ["Requested at intake", request.requested_amount == null ? "" : currency.format(request.requested_amount)],
    ["Program amount at intake", publishedAmount],
    ["Program term at intake", publishedTerm && `${publishedTerm} months`],
    ["Reported business activity", facts.industry_description || ""],
    ["Reported industry codes", classifications],
  ].filter(([, value]) => value);

  return <details className={styles.request}>
    <summary><span className={styles.label}>Requested program</span> <strong>{request.name}</strong>
      {outside && <span className={styles.flag}>Amount outside published range</span>}
    </summary>
    <div className={styles.body}>
      <dl>{data.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <div className={styles.footer}>
        <span>Staff underwriting review{request.terms_version != null && ` · Terms version ${request.terms_version} at intake`}</span>
        {canOpenCatalog && <Link className="linky" href={`/settings?section=funding_programs&program=${encodeURIComponent(request.program_key)}`}>View current program</Link>}
      </div>
    </div>
  </details>;
}
