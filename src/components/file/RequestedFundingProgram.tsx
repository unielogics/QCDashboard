import { ActionIcon } from "@/components/ds/ActionIcon";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { QUIDITY_PURPOSES } from "@/lib/quiditySubmission";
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
  requested_funding_programs?: ProgramSnapshot[];
  small_business_loan_facts: {
    sic_code?: string | null;
    naics_code?: string | null;
    industry_description?: string | null;
    use_of_funds?: string[] | null;
    primary_use_of_funds?: string | null;
  };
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
    return <div className="sub" role="alert">Requested program could not be loaded. <ActionIcon icon="refresh" label={"Try again"} type="button" className="linky" onClick={() => void query.refetch()} /></div>;
  }
  if (!query.data || query.data.intake_id !== intakeId) return null;
  return <RequestedFundingProgramDetails review={query.data} canOpenCatalog={canOpenCatalog} />;
}

export function RequestedFundingProgramDetails({ review, canOpenCatalog }: { review: IntakeProgramReview; canOpenCatalog: boolean }) {
  const programs = review.requested_funding_programs?.length
    ? review.requested_funding_programs
    : [review.requested_funding_program];
  const multi = programs.length > 1;
  const amount = programs[0].requested_amount;
  const facts = review.small_business_loan_facts;
  const savedUses = facts.use_of_funds ?? [];
  const purposes = savedUses.flatMap(purpose => {
    const label = QUIDITY_PURPOSES.find(([code]) => code === purpose)?.[1];
    if (!label) return [];
    return [savedUses.length > 1 && purpose === facts.primary_use_of_funds ? label + " (primary)" : label];
  });
  const codes = [facts.sic_code && `SIC ${facts.sic_code}`, facts.naics_code && `NAICS ${facts.naics_code}`].filter(Boolean).join(" · ");

  return <details className={styles.request}>
    <summary>
      <span className={styles.label}>{multi ? `Requested programs (${programs.length})` : "Requested program"}</span>{" "}
      <strong>{programs.map(program => program.name).join(" · ")}</strong>
      {!multi && programs[0].amount_status === "outside_published_range" && <span className={styles.flag}>Amount outside published range</span>}
    </summary>
    <div className={styles.body}>
      <dl>
        {amount != null && <div><dt>Requested at intake</dt><dd>{currency.format(amount)}</dd></div>}
        {purposes.length > 0 && <div><dt>Use of funds</dt><dd>{purposes.join(" · ")}</dd></div>}
        {facts.industry_description && <div><dt>Reported business activity</dt><dd>{facts.industry_description}</dd></div>}
        {codes && <div><dt>Reported industry codes</dt><dd>{codes}</dd></div>}
      </dl>
      {programs.map(program => {
        const publishedAmount = range(program.minimum_amount, program.maximum_amount, currency.format);
        const term = range(program.minimum_term_months, program.maximum_term_months, String);
        return <section key={program.program_key} className={styles.program} aria-label={program.name}>
          {multi && <h3>{program.name}</h3>}
          {multi && program.amount_status === "outside_published_range" && <span className={styles.flag}>Amount outside published range</span>}
          <dl>
            {publishedAmount && <div><dt>Program amount at intake</dt><dd>{publishedAmount}</dd></div>}
            {term && <div><dt>Program term at intake</dt><dd>{term} months</dd></div>}
          </dl>
          <div className={styles.footer}>
            <span>Staff underwriting review{program.terms_version != null && ` · Terms version ${program.terms_version} at intake`}</span>
            {canOpenCatalog && <Link className="linky" href={`/settings?section=funding_programs&program=${encodeURIComponent(program.program_key)}`}>{multi ? `View ${program.name} in Programs` : "View current program"}</Link>}
          </div>
        </section>;
      })}
    </div>
  </details>;
}
