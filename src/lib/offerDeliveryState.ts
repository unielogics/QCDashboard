export type OfferDeliveryItem = {
  id: string;
  item_key?: string;
  source_id?: string;
  source_version?: number;
  kind: "merchant_offer" | "production_term_sheet" | "application_term_sheet" | "evidence_file";
  label: string;
  title: string;
  file_name: string;
  content_type: string;
  status: string;
  decision_status: string;
  responded_at?: string | null;
  responded_name?: string | null;
  expires_at?: string | null;
  /** How the decision reached the file: "desk" when the desk decided with nothing sent. Desk reads only. */
  decision_contact_name?: string | null;
  response_basis?: "desk_approval" | "client_outside_system" | "relayed_by_partner" | "signed_paperwork" | null;
  response_channel?: string | null;
  response_statement?: string | null;
  response_reason?: string | null;
};

export type OfferDelivery = {
  id: string;
  subject: string;
  status: string;
  sent_at?: string | null;
  expires_at?: string | null;
  recipient_emails: string[];
  items: OfferDeliveryItem[];
  /** "desk_record": the desk decided on this exact version itself. Nothing was sent or shown to the client. */
  origin?: "client_delivery" | "desk_record";
  recorded_at?: string | null;
};

export type DeliveredTerms = { kind: string; id: string; version: number };

export function matchesDeliveredTerms(item: OfferDeliveryItem, terms: DeliveredTerms) {
  return item.kind === terms.kind && (item.item_key === `${terms.kind}:${terms.id}:v${terms.version}` ||
    (item.source_id === terms.id && item.source_version === terms.version));
}

export function termsReferenceMatches(reference: DeliveredTerms | null, terms: DeliveredTerms | null) {
  if (!reference || !terms) return false;
  const kind = reference.kind === "client_terms" ? "application_term_sheet" : reference.kind;
  return kind === terms.kind && reference.id === terms.id && reference.version === terms.version;
}

export const isDeskRecord = (delivery: Pick<OfferDelivery, "origin">) => delivery.origin === "desk_record";
export const isDecided = (item: Pick<OfferDeliveryItem, "decision_status" | "status">) => ["accepted", "declined"].includes(item.decision_status || item.status);
/** When a record began to count: the email reached the client, or the desk wrote its own decision down. */
const startedAt = (delivery: OfferDelivery) => delivery.sent_at || (isDeskRecord(delivery) ? delivery.recorded_at : null) || null;
const time = (value: string | null | undefined) => (value ? Date.parse(value) || 0 : 0);

/** The copies of this exact version that count: emailed to the client, or decided by the desk itself. */
function recordsOf(deliveries: OfferDelivery[], terms: DeliveredTerms) {
  return deliveries.flatMap(delivery => {
    if (!startedAt(delivery) || ["sending", "failed"].includes(delivery.status)) return [];
    return delivery.items.filter(item => matchesDeliveredTerms(item, terms)).map(item => ({ delivery, item }));
  });
}

/** A response always answers one immutable terms version. Once that version has a decision the decision
 *  stands, whatever is sent afterwards: closing is built on it. Until then the newest copy is the open one. */
export function currentTermsDelivery(deliveries: OfferDelivery[], terms: DeliveredTerms | null) {
  if (!terms) return null;
  const matching = recordsOf(deliveries, terms);
  const decided = matching.filter(entry => isDecided(entry.item));
  if (decided.length) return decided.sort((a, b) => time(b.item.responded_at) - time(a.item.responded_at))[0];
  matching.sort((a, b) => time(startedAt(b.delivery)) - time(startedAt(a.delivery)));
  return matching[0] ?? null;
}

/** Whether this exact version ever reached the client through a delivery. A desk decision does not count. */
export function deliveredToClient(deliveries: OfferDelivery[], terms: DeliveredTerms | null) {
  return Boolean(terms && recordsOf(deliveries, terms).some(entry => !isDeskRecord(entry.delivery)));
}
