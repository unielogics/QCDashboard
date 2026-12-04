"use client";

import { useEffect, useId, useRef, useState, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type MouseEventHandler, type Ref } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/design-system/Icon";
import { cx } from "./index";
import styles from "./ActionIcon.module.css";

type ActionIconProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onClick" | "color" | "title" | "aria-label"> & {
  icon: string;
  /** The action's accessible name, including document/context where useful. */
  label: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  tone?: "default" | "pri" | "danger" | "ok";
  pressed?: boolean;
  busy?: boolean;
  size?: number;
  title?: string;
  tooltip?: string;
  disabledReason?: string;
  href?: string;
  target?: AnchorHTMLAttributes<HTMLAnchorElement>["target"];
  rel?: string;
  download?: AnchorHTMLAttributes<HTMLAnchorElement>["download"];
  referrerPolicy?: AnchorHTMLAttributes<HTMLAnchorElement>["referrerPolicy"];
  onLinkClick?: MouseEventHandler<HTMLAnchorElement>;
  buttonRef?: Ref<HTMLButtonElement>;
  linkRef?: Ref<HTMLAnchorElement>;
};

/** A compact utility action, named on hover, focus and for assistive technology. */
export function ActionIcon({ icon, label, onClick, disabled, tone, pressed, busy, size = 15, className,
  href, target, rel, download, referrerPolicy, onLinkClick, buttonRef, linkRef, title, tooltip, disabledReason,
  type = "button", "aria-describedby": describedBy, "aria-pressed": ariaPressed, ...rest }: ActionIconProps) {
  const wrap = useRef<HTMLSpanElement>(null), tip = useRef<HTMLSpanElement>(null);
  const tipId = useId();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const blocked = Boolean(disabled || busy);
  const hint = blocked && disabledReason ? disabledReason : tooltip ?? title ?? label;
  const description = [describedBy, open ? tipId : null].filter(Boolean).join(" ") || undefined;
  const classes = cx("btn", "sm", "iconbtn", styles.trigger, tone === "pri" && "pri", tone === "danger" && "danger", tone === "ok" && "ok", busy && "busy", className);
  const hide = () => { setOpen(false); setPosition(null); };

  useEffect(() => {
    if (!open) return;
    const place = () => {
      if (!wrap.current || !tip.current) return;
      const source = wrap.current.getBoundingClientRect(), bounds = tip.current.getBoundingClientRect();
      setPosition({ left: Math.max(8, Math.min(source.left + source.width / 2 - bounds.width / 2, window.innerWidth - bounds.width - 8)),
        top: source.top - bounds.height - 8 >= 8 ? source.top - bounds.height - 8 : Math.min(source.bottom + 8, window.innerHeight - bounds.height - 8) });
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation();
      setOpen(false); setPosition(null);
    };
    const frame = requestAnimationFrame(place);
    document.addEventListener("keydown", escape, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { cancelAnimationFrame(frame); document.removeEventListener("keydown", escape, true); window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open, hint]);

  const glyph = <Icon name={icon} size={size} style={{ width: size, height: size }} aria-hidden="true" focusable="false" />;
  const linkRel = target === "_blank" ? [...new Set([...(rel ?? "").split(/\s+/).filter(Boolean), "noopener", "noreferrer"])].join(" ") : rel;
  const host = wrap.current?.closest<HTMLElement>(".app") ?? (typeof document !== "undefined" ? document.body : null);
  return <span ref={wrap} className={cx("action-icon", styles.wrap)} data-action-label={label}
    tabIndex={blocked ? 0 : undefined} role={blocked ? "group" : undefined} aria-label={blocked ? label : undefined}
    aria-describedby={blocked ? description : undefined}
    onMouseEnter={() => setOpen(true)} onMouseLeave={hide} onFocus={() => setOpen(true)} onBlur={hide}>
    {href && !blocked ? <a {...rest as AnchorHTMLAttributes<HTMLAnchorElement>} ref={linkRef} className={classes}
      href={href} target={target} rel={linkRel} download={download} referrerPolicy={referrerPolicy} onClick={onLinkClick}
      aria-label={label} aria-describedby={description}>{glyph}</a>
      : <button {...rest} ref={buttonRef} type={type} className={classes} disabled={blocked} onClick={onClick}
        aria-label={label} aria-describedby={description} aria-pressed={pressed ?? ariaPressed} aria-busy={busy || rest["aria-busy"] || undefined}>{glyph}</button>}
    {open && host ? createPortal(<span ref={tip} id={tipId} role="tooltip" className={styles.tooltip}
      style={{ left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? "visible" : "hidden" }}>{hint}</span>, host) : null}
  </span>;
}
