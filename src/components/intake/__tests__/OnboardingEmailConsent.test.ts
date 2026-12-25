import { describe, expect, it } from "vitest";
import { NO_SMS_CHOICES, smsChoicesBody } from "../OnboardingConsent";

describe("email marketing consent on application starts", () => {
  it("starts with no grants and never infers text consent from email choices", () => {
    expect(NO_SMS_CHOICES).toEqual({ email: false, emailMarketing: false, transactional: false, marketing: false });
    for (const emailMarketing of [false, true]) {
      expect(smsChoicesBody({ ...NO_SMS_CHOICES, email: true, emailMarketing })).toEqual({
        application_email_consent: true,
        email_marketing_consent: emailMarketing,
        sms_transactional_consent: false,
        sms_marketing_consent: false,
      });
    }
  });

  it("keeps required application notices and optional SMS separate from marketing email", () => {
    const choices = { ...NO_SMS_CHOICES, email: true, transactional: true, marketing: true };
    expect(smsChoicesBody(choices).email_marketing_consent).toBe(false);
    expect(smsChoicesBody({ ...choices, emailMarketing: true }).email_marketing_consent).toBe(true);
  });
});
