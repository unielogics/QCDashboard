"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { useCurrentUser, useGoogleConnection } from "@/hooks/useApi";
import { isActive, navForUser } from "./nav.config";
import { mobileNavigation } from "./mobileNavigation";
import { ToolsDrawer } from "./ToolsDrawer";
import { useNavBadges } from "./useNavBadges";

export function MobileBottomNav() {
  const pathname = usePathname() || "/";
  const { data: user } = useCurrentUser();
  const { data: googleConn } = useGoogleConnection(!!user && !((user.role === "client" || user.role === "dealer") && !user.can_access_funding));
  const [toolsOpen, setToolsOpen] = useState(false);
  const nav = navForUser(user);
  const badges = useNavBadges(user?.role);

  const { items, overflow } = mobileNavigation(nav, !!googleConn?.gmail_connected);
  const more = [...overflow, ...nav.tools];
  const extraCount = overflow.flatMap(group => group.items)
    .reduce((sum, item) => sum + (item.badge ? badges[item.badge] ?? 0 : 0), 0);
  const moreActive = more.some(group => group.items.some(item => isActive(item, pathname)));

  return (
    <>
      <nav className="mobile-bottom-nav" aria-label="Primary mobile navigation">
        <div className="mobile-bottom-nav-scroll">
          {items.map((item) => {
            const active = isActive(item, pathname);
            const count = item.badge ? badges[item.badge] ?? 0 : 0;
            return (
              <Link key={item.href} href={item.href} className={active ? "on" : ""}
                aria-label={item.label} aria-current={active ? "page" : undefined}>
                <span className="mobile-bottom-nav-icon">
                  <Icon name={item.icon} size={18} />
                  {count > 0 ? <span className="mobile-bottom-nav-badge">{count > 99 ? "99+" : count}</span> : null}
                </span>
                <span>{item.href === "/" ? "Home" : item.href === "/client/dealer-intakes" ? "Readiness" : item.label}</span>
              </Link>
            );
          })}
          {more.length > 0 ? (
            <button type="button" className={moreActive || toolsOpen ? "on" : ""}
              aria-haspopup="dialog" aria-expanded={toolsOpen} onClick={() => setToolsOpen(true)}>
              <span className="mobile-bottom-nav-icon"><Icon name="more" size={18} />
                {extraCount > 0 && <span className="mobile-bottom-nav-badge">{extraCount > 99 ? "99+" : extraCount}</span>}
              </span>
              <span>More</span>
            </button>
          ) : null}
        </div>
      </nav>
      <ToolsDrawer open={toolsOpen} onClose={() => setToolsOpen(false)} groups={more} badges={badges} />
    </>
  );
}
