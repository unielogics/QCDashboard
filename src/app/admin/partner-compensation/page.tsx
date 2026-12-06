"use client";
import { useCurrentUser } from "@/hooks/useApi";
import { Card } from "@/components/ds";
import { Role } from "@/lib/enums.generated";
import { PartnerCompensationDesk } from "@/components/operator/PartnerCompensationDesk";
export default function PartnerCompensationPage() {
  const viewer = useCurrentUser();
  if (!viewer.authReady || !viewer.authScope || !viewer.data) return <Card>Checking partner operations access…</Card>;
  if (viewer.data.role !== Role.SUPER_ADMIN && viewer.data.role !== Role.LOAN_EXEC) return <Card>Partner compensation is managed by authorized QC staff.</Card>;
  return <PartnerCompensationDesk key={`${viewer.authScope}:${viewer.data.id}:${viewer.data.role}`} authScope={`${viewer.authScope}:${viewer.data.id}:${viewer.data.role}`} />;
}
