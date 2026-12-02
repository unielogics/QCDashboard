import type { CommunicationDelivery } from "./communicationDelivery";

export interface LoanCollectionPolicy {
  revision: number;
  effective_from: string;
  timezone: string;
  reminders_enabled: boolean;
  email_enabled: boolean;
  sms_enabled: boolean;
  reminder_days_before: number[];
  due_day_reminder: boolean;
  overdue_reminder_days: number[];
  send_hour_local: number;
  late_after_days: number;
  late_fee_enabled: boolean;
  late_fee_grace_days: number;
  late_fee_type: "flat" | "percentage";
  late_fee_flat_cents: number;
  late_fee_percent: number;
  updated_at?: string | null;
  updated_by_user_id?: string | null;
}

export interface LoanLateFee {
  id: string; installment_id: string; sequence: number; due_date: string;
  amount_cents: number; basis_cents: number; assessed_on: string;
  status: "assessed" | "waived"; waived_at: string | null; waiver_reason: string | null;
}

export interface LoanCollectionActivity {
  as_of: string;
  policy: LoanCollectionPolicy;
  summary: { assessed_fee_cents: number; waived_fee_cents: number; outstanding_fee_cents: number };
  fees: LoanLateFee[];
  fee_count?: number;
  notification_count?: number;
  notifications: LoanCollectionNotification[];
}

export interface LoanCollectionNotification {
  id: string;
  profile_id?: string;
  installment_id: string;
  sequence: number;
  kind: string;
  channel: "sms" | "email";
  scheduled_on: string;
  status: string;
  detail: string | null;
  created_at: string;
  recipient?: string | null;
  subject?: string | null;
  body?: string | null;
  dispatch_id?: string | null;
  dispatch_key?: string | null;
  delivery?: CommunicationDelivery;
  attempts?: {
    id: string;
    idempotency_key?: string | null;
    created_at: string;
    status: string;
    detail?: string | null;
    provider_message_id?: string | null;
    delivery?: CommunicationDelivery;
    retry_of_dispatch_id?: string | null;
  }[];
}

export interface LoanCollectionDeliveryResult {
  notification: LoanCollectionNotification;
  dispatch_id: string;
  delivery: CommunicationDelivery;
}

export function localCollectionDate(timezone = "America/New_York", now = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (type: string) => parts.find(part => part.type === type)!.value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  } catch {
    return localCollectionDate("America/New_York", now);
  }
}

export function collectionDays(value: string): number[] | null {
  if (!value.trim()) return [];
  const tokens = value.split(",").map(part => part.trim());
  if (tokens.length > 12 || tokens.some(part => !/^\d+$/.test(part) || Number(part) < 1 || Number(part) > 365)) return null;
  return [...new Set(tokens.map(Number))].sort((a, b) => a - b);
}

