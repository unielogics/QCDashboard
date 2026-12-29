import { describe, expect, it } from "vitest";
import {
  assistantStatus, callbackTime, canAct, exactResponse, responseLabel, responseMode, responseOperator, responseTime, safeResume, taskNotification, type ResponseItem,
} from "@/lib/leadResponse";
import { responseInbox, responseLink, responseTarget } from "@/lib/leadResponseLinks";
import type { Notification, User } from "@/lib/types";

const id = "12345678-8765-4098-9000-000000000001";
const other = "12345678-8765-4098-9000-000000000002";
const task = {
  intake_id: id, verified: true, locale: "en", phase: 0, status: "open",
  started_at: "2026-12-28T15:00:00Z", due_at: "2026-12-28T15:02:00Z",
  attempted_at: "2026-12-28T15:00:10Z", connected_at: null,
} as ResponseItem;
const now = (elapsed: number) => Date.parse(task.started_at) + 1000 * elapsed;

describe("Lead Response Center", () => {
  it("requires an active funding operator before asking the backend for roster access", () => {
    const user = { id: "a", account_status: "active", role: "loan_exec", can_access_funding: true } as User;
    expect(responseOperator(user)).toBe(true);
    expect(responseOperator({ ...user, role: "super_admin" })).toBe(true);
    expect(responseOperator({ ...user, role: "client" })).toBe(false);
    expect(responseOperator({ ...user, account_status: "suspended" })).toBe(false);
    expect(responseOperator({ ...user, can_access_funding: false })).toBe(false);
    expect(responseOperator({ ...user, consoles: [] })).toBe(false);
    expect(responseOperator(undefined)).toBe(false);
  });

  it("keeps counting through ownership and attempt until conversation or close", () => {
    const claimed = { ...task, acknowledged_at: task.started_at };
    expect(responseTime(claimed, now(0)).text).toBe("120s left");
    expect(responseTime(claimed, now(59)).text).toBe("61s left");
    expect(responseTime(claimed, now(60)).text).toBe("Backup · 60s left");
    expect(responseTime(claimed, now(90)).text).toBe("Supervisor · 30s left");
    expect(responseTime(claimed, now(119.2)).text).toBe("Supervisor · 1s left");
    expect(responseTime(claimed, now(120)).text).toBe("Missed · 0s over");
    expect(responseTime({ ...task, connected_at: task.started_at }, now(130)).text).toBe("Conversation logged");
    expect(responseTime({ ...task, status: "closed" }, now(130)).text).toBe("Closed");
    expect(responseTime({ ...task, due_at: "invalid" }, now(130)).text).toBe("Check deadline");
  });

  it("rejects duplicate, invalid and foreign records or deep links", () => {
    expect(exactResponse([task], id)).toBe(true);
    expect(exactResponse([task], other)).toBe(false);
    expect(exactResponse([task, task], null)).toBe(false);
    expect(exactResponse([{ ...task, intake_id: "../" }], null)).toBe(false);
    const target = (search: string) => responseTarget(new URLSearchParams(search));
    expect(target("view=response&unexpected=value")).toBe(responseInbox);
    expect(target("view=response&intake_id=" + id)).toBe(responseLink(id));
    expect(target("view=response&intake_id=" + id + "&intake_id=" + other)).toBeNull();
    expect(target("view=response&view=concierge")).toBeNull();
    expect(target("view=response&intake_id=..%2F")).toBeNull();
    expect(responseLabel("free-text campaign marker")).toBe("Other");
  });

  it("only assistant mode stops at acceptance and a failed receipt returns to staff", () => {
    const pending: ResponseItem = { ...task, mode: "assistant", assistant_status: "pending" };
    const accepted: ResponseItem = { ...pending, assistant_status: "accepted", assistant_accepted_at: "2026-12-28T15:00:25Z" };
    expect(responseMode(pending)).toBe("Assistant first");
    expect(assistantStatus(pending)).toBe("Assistant pending");
    expect(responseTime(pending, now(90)).text).toBe("Supervisor · 30s left");
    expect(assistantStatus(accepted)).toBe("Provider accepted");
    expect(responseTime(accepted, now(130)).text).toBe("Accepted in 25s");
    expect(responseTime({ ...accepted, mode: "exception" }, now(130)).text).toBe("Missed · 10s over");
    expect(responseMode({ ...pending, mode: "review" })).toBe("Review only");
    expect(assistantStatus({ ...accepted, assistant_status: "delivered", assistant_delivered_at: null })).toBe("Check receipt");
  });

  it("labels all canonical acquisition sources and follow-up events without showing raw tags", () => {
    expect(["google_search", "google_pmax", "facebook", "instagram", "meta", "referral", "direct", "organic", "unknown"]
      .map(responseLabel)).toEqual(["Google Search", "Google Performance Max", "Facebook", "Instagram", "Meta", "Referral", "Direct", "Organic", "Unknown"]);
    expect(["assistant_eligible", "callback_requested", "paused", "archived"].map(responseLabel))
      .toEqual(["Assistant eligible", "Callback requested", "Paused", "Archived"]);
  });

  it("keeps callback timing and attestation separate and restricted to its current owner", () => {
    const requested: ResponseItem = { ...task, mode: "callback", callback_requested_at: "2026-12-28T15:01:20Z",
      owner_id: "staff", allowed_actions: ["callback_done"] };
    expect(responseMode(requested)).toBe("Staff needed");
    expect(callbackTime(requested, now(90))).toBe("Callback requested · 10s ago");
    expect(canAct(requested, "staff", "callback_done")).toBe(true);
    expect(canAct(requested, "other", "callback_done")).toBe(false);
    for (const action of ["attempt","connected","callback_done"] as const) {
      const legacy = { ...requested, allowed_actions: [action] };
      expect(canAct({ ...legacy, suppressed: true }, "staff", action)).toBe(false);
      expect(canAct({ ...legacy, verified: false }, "staff", action)).toBe(false);
      expect(canAct({ ...legacy, status: "closed" }, "staff", action)).toBe(false);
    }
    expect(canAct({ ...requested, callback_requested_at: null }, "staff", "callback_done")).toBe(false);
    const called = { ...requested, callback_completed_at: "2026-12-28T15:01:32Z" };
    expect(canAct(called, "staff", "callback_done")).toBe(false);
    expect(callbackTime(called, now(130))).toBe("Callback logged · 12s");
    expect(responseTime(called, now(130)).text).toBe("Target met");
    expect(responseMode(called)).toBe("Callback complete");
    expect(responseTime({ ...called, callback_completed_at: task.due_at }, now(160)).text).toBe("Target met");
    expect(responseTime({ ...called, callback_completed_at: "2026-12-28T15:02:01Z" }, now(160)).text).toBe("Late response");
    expect(responseTime({ ...called, mode: "exception" }, now(130)).text).toBe("Missed · 10s over");
  });

  it("discards arbitrary notification text and destinations, and hides another recipient", () => {
    const signal = { event_type: "lead_response", target_type: "lead_response", target_id: id, recipient_user_id: "a",
      title: "private", body: "private", deep_link: "https://outside.example" } as Notification;
    expect(taskNotification(signal)).toBeNull();
    expect(taskNotification(signal, "b")).toBeNull();
    expect(taskNotification({ ...signal, target_id: "../" }, "a")).toBeNull();
    const visible = taskNotification(signal, "a");
    expect(visible?.deep_link).toBe(responseLink(id));
    expect(visible?.title + " " + visible?.body).not.toContain("private");
  });

  it("only copies the canonical localized public application URL", () => {
    const resume_url = "https://qualifiedcommercial.com/ultraflex?resume=1#apply";
    const item = { ...task, resume_url };
    expect(safeResume(item)).toBe(resume_url);
    const es = "https://qualifiedcommercial.com/es/ultraflex?resume=1#apply";
    expect(safeResume({ ...item, locale: "es", resume_url: es })).toBe(es);
    expect(safeResume({ ...item, locale: "es" })).toBeNull();
    expect(safeResume({ ...item, verified: false })).toBeNull();
    expect(safeResume({ ...item, suppressed: true })).toBeNull();
    expect(safeResume({ ...item, status: "closed" })).toBeNull();
    expect(safeResume({ ...item, submitted_at: task.started_at })).toBeNull();
    expect(safeResume({ ...item, resume_url: resume_url + "?token=x" })).toBeNull();
    expect(safeResume({ ...item, resume_url: resume_url.replace(".com", ".com.evil") })).toBeNull();
  });
});
