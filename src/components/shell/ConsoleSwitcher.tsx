"use client";

import { PageActionMenu, type PageActionMenuItem } from "@/components/ds/PageActionMenu";
import { Role } from "@/lib/enums.generated";
import { adminPartnerAccounts, adminPartnerWorkspaceHref } from "@/lib/adminPartnerWorkspace";
import { isReferralPartner } from "@/lib/roleAccess";
import type { ConsoleLink } from "@/lib/types";

export function ConsoleSwitcher({
  consoles = [],
  current,
  role,
}: {
  consoles?: ConsoleLink[];
  current: ConsoleLink["key"];
  role?: string;
}) {
  if (!role || isReferralPartner(role)) return null;

  if (role !== Role.SUPER_ADMIN) {
    if (consoles.length < 2) return null;

    return (
      <nav className="chip" aria-label="Consoles">
        {consoles.map((console, index) => (
          <span key={console.key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {index > 0 ? <span aria-hidden="true" style={{ color: "var(--faint)" }}>·</span> : null}
            {console.key === current ? <b aria-current="page">{console.label}</b> : (
              <a href={console.url} title={`Open ${console.label} under the same account`} style={{ color: "var(--accent)", textDecoration: "none" }}>
                {console.label}
              </a>
            )}
          </span>
        ))}
      </nav>
    );
  }

  const items: PageActionMenuItem[] = [
    ...consoles.map(({ key, label, url }) => ({
      label,
      href: url,
      group: "Consoles",
      disabled: key === current,
    })),
    ...adminPartnerAccounts.map(({ account, label }) => ({
      label,
      href: adminPartnerWorkspaceHref(account),
      group: "Partner accounts",
    })),
  ];
  const active = consoles.find(({ key }) => key === current);
  return <PageActionMenu items={items} label="Switch view" showLabel triggerLabel={active?.label ?? "Switch view"} />;
}
