import type { ReactNode } from "react";
import { PartnerWorkspaceNav } from "@/components/broker/workspace/PartnerWorkspaceNav";
export default function PartnerLayout({ children }: { children: ReactNode }) {
  return <div><PartnerWorkspaceNav />{children}</div>;
}
