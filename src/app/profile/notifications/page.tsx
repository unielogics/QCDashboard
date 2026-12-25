"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Icon } from "@/components/design-system/Icon";
import { Btn, CellChip, PageHeader, Panel } from "@/components/ds";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { activityTime, editable, emailNotice, eveningAlerts, readPreferences, samePreferences, type Preferences } from "./preferences";
import styles from "./notifications.module.css";

const endpoint = "/notifications/lead-preferences";

export default function LeadNotificationsPage() {
  const me = useCurrentUser();
  if (me.isError) return <div role="alert">Could not check your access. <Btn onClick={() => void me.refetch()}>Try again</Btn></div>;
  if (!me.authScope || !me.data) return <div role="status">Checking your access…</div>;
  if (me.data.role !== Role.SUPER_ADMIN || me.data.account_status !== "active") {
    return <div role="alert">These preferences are available to super admins only. <Link href="/profile">Back to Profile</Link></div>;
  }
  const scope = me.authScope + ":" + me.data.id;
  return (
    <div className={styles.page}>
      <Link href="/profile" className={styles.back}><Icon name="arrowL" size={14} />Profile</Link>
      <PageHeader title="Lead notifications" lede="These preferences apply only to your account." />
      <PreferencesPanel key={scope} scope={scope} email={me.data.email} />
    </div>
  );
}

function PreferencesPanel({ scope, email }: { scope: string; email: string }) {
  const call = useAuthedApi();
  const client = useQueryClient();
  const queryKey = ["lead-preferences", scope];
  const [draft, setDraft] = useState<Preferences | null>(null);
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => readPreferences(await call(endpoint, { signal, retryDelaysMs: [] }), email),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    networkMode: "always",
  });
  const save = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: async (next: Preferences) => {
      const saved = readPreferences(await call(endpoint, {
        method: "PUT", body: JSON.stringify(editable(next)),
      }), email);
      if (!samePreferences(saved, next)) throw new Error("Unconfirmed save.");
      return saved;
    },
  });

  const data = query.data;
  if (query.isError) {
    return <Panel><div role="alert">Could not load lead preferences. <Btn onClick={() => void query.refetch()}>Try again</Btn></div></Panel>;
  }
  if (!data) return <Panel><div role="status">Loading lead preferences…</div></Panel>;

  const values = draft ?? editable(data);
  const dirty = !samePreferences(values, data);
  const off = !data.new_leads && !data.daily_report;
  const status = off ? "Off" : data.new_leads && data.daily_report ? "Both on" : data.new_leads ? "Alerts only" : "Report only";
  const quickStart = off && !dirty && data.channel === "both" && data.report_hour === 18;
  const notice = values.channel !== "bell" && emailNotice(data);

  function edit(change: Partial<Preferences>) {
    save.reset();
    setDraft({ ...values, ...change });
  }

  function submit(next: Preferences) {
    if (save.isPending) return;
    save.mutate(next, {
      // Per-call handlers stop when this account's panel unmounts.
      onSuccess: saved => {
        void client.cancelQueries({ queryKey });
        client.setQueryData(queryKey, saved);
        setDraft(null);
      },
    });
  }

  return (
    <Panel title="Your notifications" actions={<CellChip tone={off ? "mut" : "pet"}>{status}</CellChip>}>
      <form aria-label="Lead preferences" aria-busy={save.isPending}
        onSubmit={event => { event.preventDefault(); if (dirty) submit(values); }}>
        <fieldset disabled={save.isPending} className={styles.controls}>
          <legend className="sr-only">Lead preferences</legend>
          <label className={styles.option}>
            <span className={styles.icon}><Icon name="bell" size={17} /></span>
            <span>
              <strong id="alerts-label">New lead alerts</strong>
              <span className={styles.detail} id="alerts-desc">One alert per new QC file from any source. Contact requests without a file get separate alerts. QC checks every minute after you opt in.</span>
            </span>
            <input type="checkbox" role="switch" aria-labelledby="alerts-label" aria-describedby="alerts-desc"
              checked={values.new_leads} onChange={event => edit({ new_leads: event.target.checked })} />
          </label>

          <label className={styles.option}>
            <span className={styles.icon}><Icon name="reports" size={17} /></span>
            <span>
              <strong id="report-label">Daily activity report</strong>
              <span className={styles.detail} id="report-desc">Totals for new files, separate contact requests, applications, confirmed funding, uploads, chats and bookings.</span>
            </span>
            <input type="checkbox" role="switch" aria-labelledby="report-label" aria-describedby="report-desc"
              checked={values.daily_report} onChange={event => edit({ daily_report: event.target.checked })} />
          </label>

          <fieldset className={styles.group} disabled={!values.daily_report}>
            <legend>Report time · Eastern</legend>
            <div className={styles.choices}>
              {([8, 18] as const).map(hour => (
                <label key={hour}>
                  <input type="radio" name="report_hour" value={hour} checked={values.report_hour === hour}
                    onChange={() => edit({ report_hour: hour })} />
                  {hour === 8 ? "8 AM" : "6 PM"}
                </label>
              ))}
            </div>
            <p className={styles.detail} aria-live="polite">
              {values.report_hour === 18 ? "Covers 6 PM Eastern to 6 PM Eastern, ending on the report date." : "Covers the previous calendar day in Eastern time."}
            </p>
          </fieldset>

          <fieldset className={styles.group}>
            <legend>Delivery</legend>
            <div className={styles.choices}>
              {(["bell", "email", "both"] as const).map(channel => (
                <label key={channel}>
                  <input type="radio" name="channel" value={channel} checked={values.channel === channel}
                    onChange={() => edit({ channel })} />
                  {channel === "bell" ? "Bell" : channel === "email" ? "Email" : "Both"}
                </label>
              ))}
            </div>
            <p className={styles.detail}>
              {values.channel !== "email" && "Find bell notifications under Alerts in QC. "}
              {values.channel !== "bell" && data.destination && <>Email goes only to <strong>{data.destination}</strong>.</>}
            </p>
            {notice && <p role={notice.warning ? "alert" : "status"} className={notice.warning ? styles.warning : styles.detail}>{notice.text}</p>}
          </fieldset>
        </fieldset>

        <div className={styles.actions}>
          <div aria-live="polite" className={styles.feedback}>
            {save.isPending ? "Saving…" : save.isError ? <span role="alert" className={styles.error}>Could not confirm your changes. Please try again.</span>
              : dirty ? "Unsaved changes" : save.isSuccess ? "Preferences saved."
                : quickStart ? "Enable both by bell and email, with the report at 6 PM Eastern." : null}
          </div>
          {quickStart ?
            <Btn variant="pri" disabled={save.isPending} onClick={() => submit(eveningAlerts)}>Enable alerts and daily report</Btn> :
            <Btn variant="pri" type="submit" disabled={!dirty || save.isPending}>Save preferences</Btn>}
        </div>
      </form>
      <dl className={styles.activity}>
        <div><dt>Last alert</dt><dd>{activityTime(data.last_alert_at)}</dd></div>
        <div><dt>Last report</dt><dd>{activityTime(data.last_report_at)}</dd></div>
      </dl>
    </Panel>
  );
}
