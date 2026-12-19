"use client";

import { usePathname } from "next/navigation";
import { PageActionMenu, type PageActionMenuItem } from "@/components/ds/PageActionMenu";
import { APPLICATIONS_PATH, LOAN_FILES_PATH, NEW_APPLICATION_PATH } from "@/lib/clientWorkspaces";

export function ClientWorkspaceMenu({ auditUrl, locale }: { auditUrl: string | null; locale: "en" | "es" }) {
  const pathname = usePathname();
  const es = locale === "es";
  const loans = es ? "Expedientes de préstamo" : "Loan files";
  const applications = es ? "Mis solicitudes" : "My applications";
  const items: PageActionMenuItem[] = [
    ...(auditUrl ? [{ label: "Capital OS", href: auditUrl }] : []),
    { label: loans, href: LOAN_FILES_PATH, disabled: pathname === LOAN_FILES_PATH },
    { label: es ? "Mis solicitudes y banca" : "My applications & banking", href: APPLICATIONS_PATH, disabled: pathname === APPLICATIONS_PATH },
    { label: es ? "Iniciar una nueva solicitud" : "Start a new application", href: NEW_APPLICATION_PATH,
      disabled: pathname === NEW_APPLICATION_PATH },
  ];
  const active = pathname === APPLICATIONS_PATH ? applications
    : pathname === NEW_APPLICATION_PATH ? (es ? "Nueva solicitud" : "New application")
    : loans;
  return <PageActionMenu items={items} showLabel triggerLabel={active}
    label={es ? "Cambiar de espacio de trabajo" : "Switch workspace"} />;
}
