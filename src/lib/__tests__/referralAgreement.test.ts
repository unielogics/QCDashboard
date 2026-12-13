import { describe, expect, it } from "vitest";
import { Role } from "@/lib/enums.generated";
import { requiresFirmAgreementGate } from "@/lib/referralAgreement";

describe("the Referral Protection gate", () => {
  it("requires linked broker staff to wait only when their firm's owner must sign", () => {
    const broker = { role: Role.BROKER, referral_partner_company_id: "approved-firm" };
    expect(requiresFirmAgreementGate(broker, { required: true, owner_signing_required: true })).toBe(true);
    expect(requiresFirmAgreementGate(broker, { required: true })).toBe(false);
    expect(requiresFirmAgreementGate(broker, { required: false, owner_signing_required: true })).toBe(false);
    expect(requiresFirmAgreementGate({ role: Role.BROKER }, { required: true, owner_signing_required: true })).toBe(false);
  });

  it("preserves ordinary partner and non-partner boundaries", () => {
    expect(requiresFirmAgreementGate({ role: Role.DEALER_PARTNER }, { required: true })).toBe(true);
    expect(requiresFirmAgreementGate({ role: Role.PROFESSIONAL_REFERRAL_PARTNER }, { required: true })).toBe(true);
    expect(requiresFirmAgreementGate({ role: Role.SUPER_ADMIN }, { required: true, owner_signing_required: true })).toBe(false);
  });
});
