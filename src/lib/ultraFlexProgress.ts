// Staff see the server's saved milestones, not the current browser step or an approval score.
export type UltraFlexProgressRow = {
  ultraflex_guide_source?: string | null;
  ultraflex_progress_stage?: string | null;
  ultraflex_completion_pct?: number | null;
  ultraflex_completed_steps?: string[] | null;
  ultraflex_last_saved_at?: string | null;
  ultraflex_email_verified?: boolean | null;
  ultraflex_sms_verified?: boolean | null;
};

export type UltraFlexSavedProgress = {
  guide_source?: string | null;
  stage?: string | null;
  completion_pct?: number | null;
  completed_steps?: string[] | null;
  last_saved_at?: string | null;
  email_verified?: boolean | null;
  sms_verified?: boolean | null;
  pin_configured?: boolean;
  applicant_role?: string | null;
  annual_revenue?: string | number | null;
  use_of_funds?: string[];
};

export const ULTRAFLEX_MILESTONES = [
  ["contact", "Contact details"],
  ["business", "Business confirmed"],
  ["verification", "Contact verified"],
  ["pin", "Secure PIN set"],
  ["statements", "Three original bank PDFs"],
  ["banking", "Bank screening complete"],
  ["applicant", "Applicant confirmed"],
  ["owners", "Owner roster complete"],
  ["loan", "Loan details"],
  ["submitted", "Application submitted"],
] as const;

const guides = new Map([
  ["loan_basics", "Loan basics"],
  ["application_checklist", "Application checklist"],
  ["approval_readiness", "Approval readiness"],
]);

const stages = new Map([
  ["started", "Business and contact"], ["verification", "Contact verification"],
  ["pin", "Secure access"], ["business", "Business confirmation"], ["banking", "Bank statements"],
  ["application", "Owners and final review"], ["enhanced", "Enhanced review"],
  ["submitted", "Submitted"],
]);

export const ultraFlexGuide = (value?: string | null) => guides.get(value ?? "");
export const ultraFlexStage = (value?: string | null) => stages.get(value ?? "");
export const incompleteUltraFlex = (stage?: string | null) =>
  !!ultraFlexStage(stage) && stage !== "submitted" && stage !== "enhanced";

export function ultraFlexPercentage(stage?: string | null, value?: number | null) {
  if (!ultraFlexStage(stage) || typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100) return null;
  if ((stage === "submitted") !== (value === 100)) return null;
  return value;
}

export function ultraFlexChecklist(progress: UltraFlexSavedProgress) {
  const pct = ultraFlexPercentage(progress.stage, progress.completion_pct);
  const keys = progress.completed_steps;
  if (pct === null || !Array.isArray(keys)) return null;
  const done = new Set(keys);
  const items = ULTRAFLEX_MILESTONES.map(([key, label]) => ({ key, label, complete: done.has(key) }));
  const count = items.filter(item => item.complete).length;
  // Do not invent missing items for older or newer versions of the progress projection.
  if (done.size !== count || count * 100 !== pct * items.length || done.has("submitted") !== (pct === 100)) return null;
  return items;
}
