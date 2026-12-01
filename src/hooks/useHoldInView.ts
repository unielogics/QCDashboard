"use client";

import { useEffect } from "react";

/**
 * Keep one section at the top of the view while the page around it settles.
 *
 * A link can lead to a section that sits under cards which are still filling
 * in when it first appears. Every card that grows pushes the section further
 * down, and a single scroll made at the start is soon wrong. While `active`,
 * this brings the section back each time the page changes, and lets go the
 * moment the person scrolls, types, clicks or touches the page, or after
 * fifteen seconds. `again` re-arms it when it changes (another file on the
 * same page).
 */
export function useHoldInView(id: string | null | undefined, active: boolean, again?: unknown): void {
  useEffect(() => {
    if (!active || !id) return;
    let stopped = false, frame = 0;
    const hold = () => { frame = 0; if (!stopped) document.getElementById(id)?.scrollIntoView({ block: "start" }); };
    const schedule = () => { if (!stopped && !frame) frame = window.requestAnimationFrame(hold); };
    const observer = new MutationObserver(schedule);
    const stop = () => { stopped = true; observer.disconnect(); if (frame) window.cancelAnimationFrame(frame); frame = 0; };
    observer.observe(document.body, { childList: true, subtree: true });
    schedule();
    const timer = window.setTimeout(stop, HOLD_MS);
    for (const name of INPUTS) window.addEventListener(name, stop, { once: true, passive: true });
    return () => { stop(); window.clearTimeout(timer); for (const name of INPUTS) window.removeEventListener(name, stop); };
  }, [id, active, again]);
}

const HOLD_MS = 15_000;
/** Anything that says the person has taken over the page. */
const INPUTS = ["wheel", "keydown", "pointerdown", "touchstart"] as const;
