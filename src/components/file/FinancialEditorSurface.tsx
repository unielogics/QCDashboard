"use client";

import type { ComponentProps } from "react";
import { Drawer } from "@/components/ds/Drawer";
import { cx } from "@/components/ds";
import styles from "./FinancialEditorSurface.module.css";

/** The same editor can live in the full loan workspace or open on its own. */
export function FinancialEditorSurface({ inline = false, framed = false, ...props }: ComponentProps<typeof Drawer> & { inline?: boolean; framed?: boolean }) {
  if (!inline) return <Drawer {...props} headerClass={cx(props.headerClass, styles.drawerHeader)} bodyClass={cx(props.bodyClass, framed && styles.framedDrawerBody)} />;
  if (!props.open) return null;
  return <section className={cx(styles.surface, framed && styles.framed)} aria-label={props.ariaLabel || (typeof props.title === "string" ? props.title : undefined)}>
    {props.title || props.sub || props.headerActions ? <header className={styles.header}><div className={styles.heading}>{props.title ? <h3>{props.title}</h3> : null}{props.sub ? <p>{props.sub}</p> : null}</div>{props.headerActions ? <div className={styles.headerActions}>{props.headerActions}</div> : null}</header> : null}
    <div className={props.bodyClass}>{props.children}</div>
    {props.footer ? <div className={styles.footer}>{props.footer}</div> : null}
  </section>;
}
