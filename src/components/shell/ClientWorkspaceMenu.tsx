"use client";

import { usePathname, useSearchParams } from "next/navigation";
import styles from "./TopBar.module.css";
import { PageActionMenu, type PageActionMenuItem } from "@/components/ds/PageActionMenu";
import { APPLICATIONS_PATH, LOAN_FILES_PATH, LOAN_PORTAL_PATH, NEW_APPLICATION_PATH } from "@/lib/clientWorkspaces";

export function ClientWorkspaceMenu({ auditUrl, locale, funding = true, servicing = false }: { auditUrl: string | null; locale: "en" | "es"; funding?: boolean; servicing?: boolean }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const loanSupport = servicing && pathname === "/messages" && !!search.get("loan");
  const es = locale === "es";
  const loans = es ? "Expedientes de préstamo" : "Loan files";
  const applications = es ? "Mis solicitudes" : "My applications";
  const items: PageActionMenuItem[] = [
    ...(auditUrl ? [{ label: "Capital OS", href: auditUrl }] : []),
    ...(servicing ? [{ label: es ? "Préstamos" : "Loans", href: LOAN_PORTAL_PATH, disabled: pathname === LOAN_PORTAL_PATH }] : []),
    ...(funding ? [
    { label: loans, href: LOAN_FILES_PATH, disabled: pathname === LOAN_FILES_PATH },
    { label: es ? "Mis solicitudes y banca" : "My applications & banking", href: APPLICATIONS_PATH, disabled: pathname === APPLICATIONS_PATH },
    { label: es ? "Iniciar una nueva solicitud" : "Start a new application", href: NEW_APPLICATION_PATH,
      disabled: pathname === NEW_APPLICATION_PATH },
    ] : []),
  ];
  const active = pathname === LOAN_PORTAL_PATH || loanSupport || !funding ? (es ? "Préstamos" : "Loans") : pathname === APPLICATIONS_PATH ? applications
    : pathname === NEW_APPLICATION_PATH ? (es ? "Nueva solicitud" : "New application")
    : loans;
  const compact = active === loans && es ? "Expedientes"
    : active === applications ? (es ? "Solicitudes" : "Applications")
    : pathname === NEW_APPLICATION_PATH ? (es ? "Solicitar" : "Apply") : active;
  return <PageActionMenu items={items} showLabel triggerLabel={<span title={active}>
      <span className={styles.fullWorkspace}>{active}</span>
      <span className={styles.shortLabel}>{compact}</span>
    </span>}
    label={es ? "Cambiar de espacio de trabajo" : "Switch workspace"} />;
}
