import type { NavGroup, NavItem, RoleNav } from "./nav.config";

// Keep the mobile rail to one row. The drawer retains the original group
// labels and the same role and connection filters as the desktop sidebar.
export function mobileNavigation(nav: RoleNav, gmailConnected: boolean) {
  const seen = new Set<string>();
  const items: NavItem[] = [];
  const overflow: NavGroup[] = [];
  for (const group of nav.groups) {
    const rest: NavItem[] = [];
    for (const item of group.items) {
      if ((item.requires === "gmail" && !gmailConnected) || seen.has(item.href)) continue;
      seen.add(item.href);
      if (items.length < 4) items.push(item);
      else rest.push(item);
    }
    if (rest.length) overflow.push({ ...group, items: rest });
  }
  return { items, overflow };
}
