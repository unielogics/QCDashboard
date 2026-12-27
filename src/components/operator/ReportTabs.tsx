"use client";

import Link from "next/link";
import { navForRole } from "@/components/shell/nav.config";
import { useCurrentUser } from "@/hooks/useApi";
import styles from "./ReportTabs.module.css";

export function ReportTabs({ active }: { active: "reports" | "ads" }) {
  const viewer = useCurrentUser();
  const group = navForRole(viewer.data?.role).groups.find(g => g.id === "reporting");
  if (!viewer.authReady || !group) return null;
  return <nav aria-label="Reporting" className={styles.tabs}>
    {group.items.map(item => (
      <Link key={item.href} href={item.href} prefetch={false}
        aria-current={item.href === (active === "ads" ? "/admin/ads" : "/reports") ? "page" : undefined}>
        {item.label}
      </Link>
    ))}
  </nav>;
}
