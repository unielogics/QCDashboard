"use client";

import Link from "next/link";
import { ConsoleMenu } from "@/components/ConsoleMenu";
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

  return (
    <ConsoleMenu
      consoles={consoles}
      current={current}
      extraGroup={role === Role.SUPER_ADMIN ? {
        label: "Partner accounts",
        links: adminPartnerAccounts.map(({ account, label }) => (
          <Link key={account} href={adminPartnerWorkspaceHref(account)} role="menuitem" tabIndex={-1}>
            {label}
          </Link>
        )),
      } : undefined}
    />
  );
}
