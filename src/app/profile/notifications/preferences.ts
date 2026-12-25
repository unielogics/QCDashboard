export type Preferences = {
  new_leads: boolean;
  daily_report: boolean;
  channel: "bell" | "email" | "both";
  report_hour: 8 | 18;
};

const emailStatuses = ["off", "unconfigured", "pending", "sent", "failed", "unconfirmed", "ready"] as const;

export type LeadPreferences = Preferences & {
  email_configured: boolean;
  email_status: (typeof emailStatuses)[number];
  destination: string | null;
  last_report_at: string | null;
  last_alert_at: string | null;
};

export const eveningAlerts: Preferences = {
  new_leads: true, daily_report: true, channel: "both", report_hour: 18,
};

function validTime(value: unknown) {
  return value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));
}

// Never show an address belonging to a different account, even during an account switch.
export function readPreferences(value: unknown, email: string): LeadPreferences {
  const data = value as LeadPreferences;
  if (!data || typeof data.new_leads !== "boolean" || typeof data.daily_report !== "boolean"
    || !["bell", "email", "both"].includes(data.channel) || ![8, 18].includes(data.report_hour)
    || typeof data.email_configured !== "boolean" || !emailStatuses.includes(data.email_status)
    || !validTime(data.last_report_at) || !validTime(data.last_alert_at)
    || (data.destination !== null && (typeof data.destination !== "string" || !data.destination.trim()
      || data.destination.trim().toLowerCase() !== email.trim().toLowerCase()))) {
    throw new Error("Unable to verify lead preferences.");
  }
  return data;
}

// Allow only these four fields to cross the write boundary.
export function editable({ new_leads, daily_report, channel, report_hour }: Preferences): Preferences {
  return { new_leads, daily_report, channel, report_hour };
}

export function samePreferences(a: Preferences, b: Preferences) {
  return a.new_leads === b.new_leads && a.daily_report === b.daily_report &&
    a.channel === b.channel && a.report_hour === b.report_hour;
}

export function emailNotice(data: LeadPreferences) {
  if (!data.email_configured || data.email_status === "unconfigured") {
    return { warning: true, text: "Email delivery needs setup. Choose Bell to get alerts in QC." };
  }
  if (!data.destination) {
    return { warning: true, text: "Your account needs an email address. Choose Bell to get alerts in QC." };
  }
  switch (data.email_status) {
    case "failed": return { warning: true, text: "The last email failed. Check your account email or use Bell." };
    case "unconfirmed": return { warning: true, text: "QC could not confirm the last email. Check your inbox." };
    case "pending": return { warning: false, text: "Email pending" };
    case "sent": return { warning: false, text: "Last email sent" };
    case "ready": return { warning: false, text: "Email ready" };
    case "off": return null;
  }
}

const easternTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

export function activityTime(value: string | null) {
  return value ? easternTime.format(new Date(value)) : "None yet";
}
