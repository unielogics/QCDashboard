"use client";

// The email address and the mobile number on a file's Contact card, as things
// you act on rather than text you read.
//
// The number opens a small menu: call it (the phone or calling app takes it from
// there), text it (opens the client conversation in a popup, ready to send), or
// copy it. The address opens the email composer in a popup, with a copy icon
// beside it for the times it has to go into some other mail program.
//
// A copy is shown, not announced: the thing you clicked turns into a green tick
// for a moment (and says so if the browser refused), so nobody has to paste
// somewhere to find out whether it worked.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/design-system/Icon";
import { ActionIcon } from "@/components/ds/ActionIcon";
import { dialogPortalHost } from "@/lib/dialogStack";
import { contactPhone } from "@/lib/qcContact";

/** "+17028632888" as "+1 (702) 863-2888"; anything that is not a US number as typed. */
export function formatPhone(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  const national = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits.length === 10 ? digits : null;
  if (!national) return raw;
  return `+1 (${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
}

/** The tel: link for a number, or null when it is not one worth dialling. */
export function telHref(value: string | null | undefined): string | null {
  const raw = contactPhone(value);
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7) return null;
  if (raw.startsWith("+")) return `tel:+${digits}`;
  if (digits.length === 10) return `tel:+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `tel:+${digits}`;
  return `tel:+${digits}`;
}

/** What the last copy did, shown for a moment. */
export type CopyState = "idle" | "copied" | "failed";

/** How long the tick stays, and how long a refusal stays (it takes longer to read). */
const COPIED_FOR_MS = 2200;
const FAILED_FOR_MS = 4500;
/** A menu that copied closes itself once the tick has been seen. */
const CLOSE_AFTER_COPY_MS = 900;

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // An unfocused document or a blocked permission: fall back to the old way,
    // which copies the selection of a focused text box.
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let area: HTMLTextAreaElement | null = null;
    try {
      area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.setAttribute("aria-hidden", "true");
      area.tabIndex = -1;
      area.style.position = "fixed";
      area.style.top = "0";
      area.style.left = "0";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.focus({ preventScroll: true });
      area.select();
      return document.execCommand("copy");
    } catch {
      return false;
    } finally {
      area?.remove();
      focused?.focus({ preventScroll: true });
    }
  }
}

/** Copy, and show what happened for a moment. Resolves true when it copied. */
export function useCopied(): [CopyState, (text: string) => Promise<boolean>] {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const copy = useCallback(async (text: string) => {
    const ok = await writeClipboard(text);
    setState(ok ? "copied" : "failed");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), ok ? COPIED_FOR_MS : FAILED_FOR_MS);
    return ok;
  }, []);
  return [state, copy];
}

type MenuItem = {
  /** Stays the same while the label changes, so the choice keeps its place and its focus. */
  id: string;
  label: string;
  hint?: string;
  icon: string;
  href?: string;
  onSelect?: () => void;
  /** A choice that shows its own result: the menu stays open for it, and closes itself after a copy that worked. */
  copy?: () => Promise<boolean>;
  state?: CopyState;
};

const MENU_WIDTH = 248;

function ValueMenu({ label, items, state = "idle", children }: {
  label: string;
  items: MenuItem[];
  /** What the last copy from this menu did: the value itself wears the tick once the menu has closed. */
  state?: CopyState;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const closing = useRef<number | null>(null);
  useEffect(() => () => { if (closing.current) window.clearTimeout(closing.current); }, []);
  // Closing for any reason drops a close that was still waiting, so it cannot shut a menu opened again.
  useEffect(() => { if (!open && closing.current) { window.clearTimeout(closing.current); closing.current = null; } }, [open]);

  async function runCopy(item: MenuItem) {
    if (!item.copy || !(await item.copy())) return;
    if (closing.current) window.clearTimeout(closing.current);
    closing.current = window.setTimeout(() => { closing.current = null; setOpen(false); }, CLOSE_AFTER_COPY_MS);
  }

  const position = useCallback(() => {
    const box = trigger.current?.getBoundingClientRect();
    if (!box) return;
    const height = menu.current?.getBoundingClientRect().height ?? items.length * 54 + 12;
    const below = window.innerHeight - box.bottom - 12;
    const top = below < height && box.top > below ? box.top - height - 6 : box.bottom + 6;
    const left = Math.max(12, Math.min(box.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 12));
    setPlace({ top: Math.max(12, top), left });
  }, [items.length]);

  // Placed again when a choice's wording changes (a refusal takes a second line), so a menu that opened upward stays on screen.
  useLayoutEffect(() => { if (open) position(); }, [open, position, state]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true }));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const choices = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
        if (!choices.length) return;
        event.preventDefault();
        const at = choices.indexOf(document.activeElement as HTMLElement);
        choices[(at + (event.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length].focus({ preventScroll: true });
      } else if (event.key === "Tab") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, position]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="contact-link"
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        data-state={state === "idle" ? undefined : state}
        onClick={() => setOpen((value) => !value)}
      >
        {children}
        {state === "copied" && !open ? <Icon name="check" size={14} stroke={2.6} className="contact-done" aria-hidden /> : <Icon name="chevD" size={12} aria-hidden />}
      </button>
      <span className="contact-status" role="status">{state === "copied" ? "Copied" : state === "failed" ? "Could not copy" : ""}</span>
      {open && typeof document !== "undefined"
        // Inside the app's own root, like the dialogs, so the menu keeps the theme the page has.
        ? createPortal(
            <>
              <span className="menu-scrim menu-scrim--portal" onClick={() => setOpen(false)} />
              <div ref={menu} className="contact-menu" role="menu" aria-label={label} style={{ top: place.top, left: place.left, width: MENU_WIDTH }}>
                {items.map((item) => {
                  const body = (
                    <>
                      <Icon name={item.icon} size={15} />
                      <span><b>{item.label}</b>{item.hint ? <small>{item.hint}</small> : null}</span>
                    </>
                  );
                  if (item.href) return <a key={item.id} role="menuitem" href={item.href} onClick={() => setOpen(false)}>{body}</a>;
                  if (item.copy) {
                    return (
                      <button key={item.id} type="button" role="menuitem" data-state={item.state && item.state !== "idle" ? item.state : undefined} onClick={() => { void runCopy(item); }}>
                        {body}
                      </button>
                    );
                  }
                  return <button key={item.id} type="button" role="menuitem" onClick={() => { setOpen(false); item.onSelect?.(); }}>{body}</button>;
                })}
              </div>
            </>,
            trigger.current ? dialogPortalHost(trigger.current) : document.body,
          )
        : null}
    </>
  );
}

/** The mobile number: call it, text it, or copy it. */
export function PhoneContact({
  phone,
  firstName,
  onText,
  label = "Mobile",
}: {
  phone: string | null | undefined;
  firstName?: string | null;
  /** Omitted for people who cannot use the client conversation: the menu then offers call and copy only. */
  onText?: () => void;
  label?: string;
}) {
  const [copyState, copy] = useCopied();
  const shown = formatPhone(contactPhone(phone));
  const dial = telHref(phone);
  if (!shown) {
    return (
      <div className="kv">
        <span className="sub">{label}</span>
        <b>-</b>
      </div>
    );
  }
  const who = firstName?.trim() || "the client";
  return (
    <div className="kv">
      <span className="sub">{label}</span>
      <span className="contact-value">
        <ValueMenu
          label={`Call or text ${shown}`}
          state={copyState}
          items={[
            ...(dial ? [{ id: "call", label: `Call ${shown}`, hint: "Opens your phone or calling app", icon: "phone", href: dial }] : []),
            ...(onText ? [{ id: "text", label: `Text ${who}`, hint: "Opens the client conversation, ready to send", icon: "messages", onSelect: onText }] : []),
            {
              id: "copy",
              label: copyState === "copied" ? "Copied" : copyState === "failed" ? "Could not copy" : "Copy number",
              hint: copyState === "failed" ? `Your browser blocked it. The number is ${shown}` : shown,
              icon: copyState === "copied" ? "check" : copyState === "failed" ? "alert" : "copy",
              state: copyState,
              copy: () => copy((phone ?? "").trim()),
            },
          ]}
        >
          {shown}
        </ValueMenu>
      </span>
    </div>
  );
}

/** The email address: write to it, or copy it. */
export function EmailContact({
  email,
  onCompose,
  label = "Email",
}: {
  email: string | null | undefined;
  /** Omitted for people who cannot use the email workspace: the address then opens their own mail program. */
  onCompose?: () => void;
  label?: string;
}) {
  const [copyState, copy] = useCopied();
  const address = (email ?? "").trim();
  if (!address) {
    return (
      <div className="kv">
        <span className="sub">{label}</span>
        <b>-</b>
      </div>
    );
  }
  return (
    <div className="kv">
      <span className="sub">{label}</span>
      <span className="contact-value">
        {onCompose ? (
          <button type="button" className="contact-link" title={`Write an email to ${address}`} onClick={onCompose}>
            {address}
          </button>
        ) : (
          <a className="contact-link" href={`mailto:${address}`} title={`Write an email to ${address}`}>
            {address}
          </a>
        )}
        <ActionIcon
          icon={copyState === "copied" ? "check" : copyState === "failed" ? "alert" : "copy"}
          label={copyState === "copied" ? "Copied" : copyState === "failed" ? "Could not copy the address" : "Copy email address"}
          tone={copyState === "copied" ? "ok" : copyState === "failed" ? "danger" : undefined}
          onClick={() => { void copy(address); }}
        />
      </span>
    </div>
  );
}
