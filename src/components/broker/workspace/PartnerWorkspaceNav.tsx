"use client";

import { useCurrentUser } from "@/hooks/useApi";
import { isReferralPartner } from "@/lib/roleAccess";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PageActionMenu } from "@/components/ds/PageActionMenu";
import styles from "./PartnerWorkspace.module.css";

const destinations = [
  { label: "Files", href: "/broker/ai-underwriter-leads" },
  { label: "Clients", href: "/broker/clients" },
  { label: "Earnings", href: "/broker/earnings" },
];
export function PartnerWorkspaceNav() {
  const pathname = usePathname(), viewer = useCurrentUser();
  if (!isReferralPartner(viewer.data?.role)) return null;
  return <div className={styles.navigation}>
    <nav aria-label="Partner workspace" className={styles.destinations}>{destinations.map(item => <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined}>{item.label}</Link>)}</nav>
    <PageActionMenu label="Workspace actions" items={[
      { label: "Active programs", href: "/broker/programs" },
      { label: "Documents", href: "/broker/buckets" },
      { label: "Team messages", href: "/broker/messages" },
      { label: "Firm & team", href: "/broker/team" },
      { label: "Local introductions", href: "/broker/referrals" },
      { label: "Referral preferences", href: "/broker/referrals?view=preferences" },
      { label: "Foreclosure rescue files", href: "/foreclosure-rescues" },
      { label: "Profile & settings", href: "/profile" },
    ]} />
  </div>;
}
