"use client";

import { PageActionMenu, type PageActionMenuItem } from "@/components/ds/PageActionMenu";
import { partnerPreviewHref, type PartnerPreviewAccount } from "@/lib/partnerPreview";
import type { ConsoleLink } from "@/lib/types";

const partnerPreviews = [
  { key: "cpa", label: "CPA / tax preparer" },
  { key: "broker", label: "Broker agency" },
] as const;

export function ConsoleSwitcher({
  consoles,
  current,
  showPartnerPreviews = false,
}: {
  consoles: ConsoleLink[] | undefined;
  current: ConsoleLink["key"] | PartnerPreviewAccount;
  showPartnerPreviews?: boolean;
}) {
  if (!showPartnerPreviews && (consoles?.length ?? 0) < 2) return null;

  const groups = showPartnerPreviews ? "Consoles" : undefined;
  const items: PageActionMenuItem[] = (consoles ?? []).map(({ key, label, url }) => ({
    label,
    href: url,
    group: groups,
    disabled: key === current,
  }));

  if (showPartnerPreviews) {
    items.push(...partnerPreviews.map(({ key, label }) => ({
      label,
      href: partnerPreviewHref(key),
      group: "Account previews",
      disabled: key === current,
    })));
  }

  const active = consoles?.find(({ key }) => key === current)
    ?? partnerPreviews.find(({ key }) => key === current);

  return <PageActionMenu items={items} label="Switch view" showLabel triggerLabel={active?.label ?? "Switch view"} />;
}
