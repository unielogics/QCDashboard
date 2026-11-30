// The property a real-estate file is about.
//
// A real-estate application has no operating business to describe, so where
// other files state a business profile it states its property address (see
// `asksBusinessProfile` in ./businessProfile). The address is required when
// staff or a partner completes the application, and optional when the client is
// invited to complete it: they are asked for it in their own application.
//
// qcbackend `app/services/subject_property.py` is the authority: it stores the
// address as one line of at most 320 characters and refuses a completed
// real-estate application without one. This copy lets a form say so before the
// request. Change both.

export const PROPERTY_ADDRESS_MAX = 320;

/** The address as one line, the way the server keeps it. */
export function cleanPropertyAddress(raw: string | null | undefined): string {
  return (raw ?? "").trim().replace(/\s+/g, " ").slice(0, PROPERTY_ADDRESS_MAX);
}

/** What is wrong with the address a completed real-estate application states, or null. */
export function propertyAddressProblem(raw: string | null | undefined): string | null {
  return cleanPropertyAddress(raw) ? null : "Enter the property address. A real estate application starts from the property.";
}
