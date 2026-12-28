import { describe, expect, it } from "vitest";
import { Role } from "@/lib/enums.generated";
import type { User } from "@/lib/types";
import { clientSignInTarget, clientWorkspaces } from "@/lib/clientWorkspaces";
import { navForUser } from "@/components/shell/nav.config";

const app = "https://app.example.test";
const audit = "https://audit.example.test";
const customer: User = {
  id: "loan-customer", clerk_id: "local-test", name: "Customer", email: "customer@example.test",
  role: Role.CLIENT, account_status: "active", account_types: ["loans"],
  can_access_funding: false, can_access_audit: false, can_access_loans: true, loan_portal_enabled: true,
  consoles: [{ key: "funding", label: "Funding", url: app }],
};

describe("Loans capability navigation", () => {
  it("servicing-only has Loans and human Messages without Funding actions", () => {
    expect(clientWorkspaces(customer)).toEqual({ funding: false, loans: true, auditUrl: null });
    expect(navForUser(customer).groups.flatMap(group => group.items.map(item => item.href)))
      .toEqual(["/loan-portal", "/messages"]);
  });

  it("Audit plus Loans switches to servicing without application links", () => {
    const combined = { ...customer, role: Role.DEALER, can_access_audit: true,
      account_types: ["audit", "loans"] as User["account_types"],
      consoles: [...customer.consoles!, { key: "audit" as const, label: "Audit", url: audit }],
    };
    expect(clientWorkspaces(combined)).toEqual({ funding: false, loans: true, auditUrl: audit });
  });

  it("all three capabilities preserve existing applications and Audit", () => {
    const combined = { ...customer, can_access_funding: true, can_access_audit: true,
      account_types: ["funding", "audit", "loans"] as User["account_types"],
      consoles: [...customer.consoles!, { key: "audit" as const, label: "Audit", url: audit }],
    };
    expect(clientWorkspaces(combined)).toEqual({ funding: true, loans: true, auditUrl: audit });
  });

  it("flag, grant and account state each control entry", () => {
    for (const user of [{ ...customer, can_access_loans: false }, { ...customer, loan_portal_enabled: false }, { ...customer, account_types: [] }]) {
      expect(clientWorkspaces(user)?.loans).toBe(false);
    }
    expect(clientWorkspaces({ ...customer, account_status: "suspended" })).toBeNull();
  });

  it("resumes a facility/support deep link and discards tokens", () => {
    const id = "171cf821-67ff-4d15-a922-ca43bd41777e";
    for (const path of ["/loan-portal", "/messages"]) {
      expect(clientSignInTarget(path + "?loan=" + id + "&token=secret#private", app)).toBe(path + "?loan=" + id);
      expect(clientSignInTarget("https://foreign.test" + path + "?loan=" + id, app)).toBeNull();
    }
  });
});
