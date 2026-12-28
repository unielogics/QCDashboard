import { validIntake } from "@/lib/concierge";

export const responseInbox = "/messages?view=response";

export function responseLink(intakeId: string) {
  return `${responseInbox}&intake_id=${encodeURIComponent(intakeId)}`;
}

// Sign-in, the bell and the live queue use the same canonical route. Never
// carry a session, free-form redirect or second file ID into a destination.
export function responseTarget(params: Pick<URLSearchParams, "getAll">) {
  const views = params.getAll("view");
  if (views.length !== 1 || views[0] !== "response") return null;
  const ids = params.getAll("intake_id");
  return !ids.length ? responseInbox : ids.length === 1 && validIntake(ids[0]) ? responseLink(ids[0]) : null;
}
