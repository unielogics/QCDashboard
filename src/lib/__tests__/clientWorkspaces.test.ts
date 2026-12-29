import { describe, expect, it } from "vitest";
import { Role } from "@/lib/enums.generated";
import { clientSignInTarget, clientWorkspaces } from "@/lib/clientWorkspaces";

const origin = "https://funding.example.test";
const audit = "https://audit.example.test";
const dual = {
  role: Role.CLIENT,
  account_status: "active" as const,
  can_access_audit: true,
  can_access_funding: true,
  consoles: [
    { key: "audit" as const, label: "Audit", url: audit + "/" },
    { key: "funding" as const, label: "Funding", url: origin },
  ],
};

describe("client workspace destinations", () => {
  it("uses the two active grants and the configured audit host", () => {
    expect(clientWorkspaces(dual)).toEqual({ funding: true, loans: false, auditUrl: audit });
    expect(clientWorkspaces({ ...dual, role: Role.DEALER, can_access_funding: false }))
      .toEqual({ funding: false, loans: false, auditUrl: audit });
    expect(clientWorkspaces({ ...dual, can_access_audit: false })).toEqual({ funding: true, loans: false, auditUrl: null });
    expect(clientWorkspaces({ ...dual, consoles: [] })).toEqual({ funding: false, loans: false, auditUrl: null });
    expect(clientWorkspaces({ ...dual, account_types: ["funding"] })).toEqual({ funding: true, loans: false, auditUrl: null });
    expect(clientWorkspaces({ ...dual, account_types: ["audit"] })).toEqual({ funding: false, loans: false, auditUrl: audit });
    expect(clientWorkspaces({ ...dual, consoles: [{ key: "audit", label: "Audit", url: "javascript:void(0)" }] })?.auditUrl).toBeNull();
  });

  it("does not change staff, partner or suspended account navigation", () => {
    for (const role of [Role.SUPER_ADMIN, Role.LOAN_EXEC, Role.BROKER, Role.FIELD_REP, Role.DEALER_PARTNER]) {
      expect(clientWorkspaces({ ...dual, role })).toBeNull();
    }
    expect(clientWorkspaces({ ...dual, account_status: "suspended" })).toBeNull();
    expect(clientWorkspaces(undefined)).toBeNull();
  });

  it("retains only the four QC notification destinations and drops query strings and fragments", () => {
    const id = "171cf821-67ff-4d15-a922-ca43bd41777e";
    for (const path of ["/files/" + id, "/clients/" + id, "/admin/ai-underwriter-leads", "/profile/notifications"]) {
      expect(clientSignInTarget(path, origin)).toBe(path);
      expect(clientSignInTarget(origin + path + "?redirect_url=https://outside.test&pin=discard#secret", origin)).toBe(path);
      expect(clientSignInTarget("https://outside.test" + path, origin)).toBeNull();
      expect(clientSignInTarget("https://user@funding.example.test" + path, origin)).toBeNull();
      expect(clientSignInTarget("//funding.example.test" + path, origin)).toBeNull();
      expect(clientSignInTarget("/other/.." + path, origin)).toBeNull();
      expect(clientSignInTarget(path + "/workspace", origin)).toBeNull();
      expect(clientSignInTarget(path + "/", origin)).toBeNull();
    }
    for (const path of ["/files", "/clients", "/clients/not-a-uuid", "/files/" + id + "%2Fother",
      "/files/" + id + "x", "/admin/ai-underwriter-leads-any", "/profile", "/profile/notifications-extra"]) {
      expect(clientSignInTarget(path, origin)).toBeNull();
    }
  });

  it("resumes an explicitly selected destination after sign-in and never passes arbitrary links or secrets", () => {
    const file = "/client/dealer-intakes?intake=171cf821-67ff-4d15-a922-ca43bd41777e";
    expect(clientSignInTarget(origin + file + "&pin=bad#fragment", origin)).toEqual(file);
    expect(clientSignInTarget("/client/apply?invite=bad", origin)).toEqual("/client/apply");
    expect(clientSignInTarget(origin + "/pipeline", origin)).toEqual("/pipeline");
    const loan = "/pipeline?file=171cf821-67ff-4d15-a922-ca43bd41777e&tab=documents";
    expect(clientSignInTarget(loan + "&pin=bad", origin)).toBe(loan);
    expect(clientSignInTarget("/pipeline?file=bad&tab=bad", origin)).toBe("/pipeline");
    expect(clientSignInTarget("/?workspace=loans&token=bad", origin)).toBe("/?workspace=loans");
    for (const value of ["//outside.test/pipeline", "javascript:alert(1)", "/admin", "/client/apply/else", "/sign-in", "/"]) {
      expect(clientSignInTarget(value, origin)).toBeNull();
    }
  });
});
