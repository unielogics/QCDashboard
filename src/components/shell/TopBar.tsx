"use client";

import { Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { QCMark } from "@/components/QCMark";
import { Icon } from "@/components/design-system/Icon";
import { useUI } from "@/store/ui";
import {
  useAITasks,
  useCurrentUser,
} from "@/hooks/useApi";
import { Role } from "@/lib/enums.generated";
import { isReferralPartner } from "@/lib/roleAccess";
import { usePrimaryShortcutLabel } from "@/lib/platformShortcuts";
import { cx } from "@/components/ds";
import { ConsoleSwitcher } from "./ConsoleSwitcher";
import { ClientWorkspaceMenu } from "./ClientWorkspaceMenu";
import { clientWorkspaces, LOAN_PORTAL_PATH } from "@/lib/clientWorkspaces";
import { NotificationCenter } from "./NotificationCenter";
import styles from "./TopBar.module.css";

export default function TopBar() {
  const header = useRef<HTMLElement>(null);
  const router = useRouter();
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const toggleSidebar = useUI((s) => s.toggleSidebar);
  const setSearchOpen = useUI((s) => s.setSearchOpen);
  const aiOpen = useUI((s) => s.aiOpen);
  const setAiOpen = useUI((s) => s.setAiOpen);
  const theme = useUI((s) => s.theme);
  const toggleTheme = useUI((s) => s.toggleTheme);
  const { data: user } = useCurrentUser();
  const servingOnly = !!user && (user.role === Role.CLIENT || user.role === Role.DEALER) && !user.can_access_funding;
  const fixedLight = usePathname().startsWith("/loan-portal") || servingOnly;
  const { data: tasks = [] } = useAITasks(!!user && !servingOnly);
  const searchShortcutLabel = usePrimaryShortcutLabel("k");

  const isClient = user?.role === Role.CLIENT;
  const spaces = clientWorkspaces(user);
  // Dealer partners are a thin external role with no per-loan/AI-task
  // workflows of their own — suppress the operator Elara toggle for them too
  // (but they're not borrowers, so the "borrower-view" badge below stays
  // client-only).
  const isDealerPartner = isReferralPartner(user?.role);
  const es = user?.ui_locale === "es";
  const pendingTasks = tasks.filter((task) => task.status === "pending").length;

  useEffect(() => {
    const element = header.current;
    const app = element?.closest<HTMLElement>(".app");
    if (!element || !app) return;
    const measure = () => app.style.setProperty("--topbar-height", `${element.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => { observer.disconnect(); app.style.removeProperty("--topbar-height"); };
  }, []);

  return (
    <header ref={header} className={cx("top", styles.bar)}>
      <Link
        href={servingOnly ? LOAN_PORTAL_PATH : isDealerPartner ? "/broker/ai-underwriter-leads" : "/"}
        className={styles.home}
        aria-label={servingOnly ? (es ? "Inicio de préstamos" : "Loans home") : (es ? "Inicio de Funding" : "Funding home")}
      >
        <QCMark size={34} />
      </Link>
      {/* Sidebar collapse toggle (lifted from sidebar footer to topbar per design) */}
      <button
        type="button"
        onClick={toggleSidebar}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        aria-pressed={collapsed}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className={cx("btn sm iconbtn", styles.collapse)}
      >
        <Icon name="filter" size={14} />
      </button>

      {!servingOnly && <button
        type="button"
        onClick={() => isDealerPartner ? router.push("/broker/buckets") : setSearchOpen(true)}
        className={cx("btn topsearch", styles.search)}
        aria-haspopup={isDealerPartner ? undefined : "dialog"}
      >
        <Icon name="search" size={14} />
        <span className={styles.shortLabel}>{es ? "Buscar" : "Search"}</span>
        <span className="grow">{isDealerPartner ? "Search your files and document rooms…" : "Search loans, clients, properties…"}</span>
        {!isDealerPartner ? <span className="kbd">{searchShortcutLabel}</span> : null}
      </button>}

      {/* Read-only badge for borrower-view (client role) */}
      {isClient && (
        <span className={cx("cellchip caps c-ok", styles.borrowerBadge)}>
          <Icon name="shield" size={11} />
          {user?.ui_locale === "es" ? "Portal de cliente" : "Client portal"}
        </span>
      )}

      <span className={cx("sp", !servingOnly && styles.spacer)} />

      {!fixedLight && <button
        type="button"
        onClick={toggleTheme}
        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to Obsidian theme"}
        aria-pressed={theme === "dark"}
        title={theme === "dark" ? "Light theme" : "Obsidian theme"}
        className={cx("btn", "sm", "themebtn", styles.tool, theme === "dark" && "tone-acc")}
      >
        <Icon name={theme === "dark" ? "sun" : "moon"} size={14} />
        <span className="themebtn-l">{theme === "dark" ? "Light" : "Obsidian"}</span>
      </button>}

      {/* The same login opens its available consoles and any administrator previews. */}
      <div className={cx(styles.views, spaces && (spaces.funding || spaces.loans) && styles.clientViews)}>
        {spaces && (spaces.funding || spaces.loans)
          ? <Suspense fallback={null}><ClientWorkspaceMenu auditUrl={spaces.auditUrl} funding={spaces.funding} servicing={spaces.loans} locale={user?.ui_locale ?? "en"} /></Suspense>
          : <ConsoleSwitcher consoles={user?.consoles} current="funding" role={user?.role} />}
      </div>

      {!servingOnly && <div className={styles.alerts}><NotificationCenter /></div>}

      {/* One Elara control opens the shared chat, task, and context rail. */}
      {!isDealerPartner && !servingOnly && (
        <button
          type="button"
          onClick={() => setAiOpen(!aiOpen)}
          aria-pressed={aiOpen}
          className={cx("btn", styles.tool, aiOpen && "tone-pet")}
          aria-label={pendingTasks > 0 ? `Elara, ${pendingTasks} pending` : "Elara"}
        >
          <Icon name="bolt" size={14} />
          <span>Elara</span>
          {!aiOpen && pendingTasks > 0 && <span className="cnt sm pet">{pendingTasks}</span>}
        </button>
      )}

    </header>
  );
}
