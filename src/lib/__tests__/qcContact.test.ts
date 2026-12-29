import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlueprintBrandingSection, defaultBlueprintBranding } from "@/components/settings/BlueprintBrandingSection";
import { PhoneContact } from "@/components/file/ContactActions";
import { contactPhone, mentionsRetiredLine, QC_SUPPORT_EMAIL } from "../qcContact";

describe("current QC contact details", () => {
  it("excludes a retired number from call, text and copy menus without altering the record", () => {
    const record = Object.freeze({ phone: "(862) 384-1951" });
    const html = renderToStaticMarkup(createElement(PhoneContact, { ...record, onText: () => {} }));
    expect(html).not.toMatch(/1951|button|tel:|sms:/);
    expect(record.phone).toBe("(862) 384-1951");
    expect(contactPhone(null)).toBe("");
    expect(contactPhone("QC •1951")).toBe("");
    expect(contactPhone(" 800-555-0100 ")).toBe("800-555-0100");
  });

  it("excludes stale phone instructions from new drafts and keeps unrelated contacts", () => {
    for (const text of ["Call +1 (862) 384-1951.", "QC •1951", "Use the QC phone ending in 1951.",
      "Llame al 1-862-384-1951. STOP para cancelar.", "tel:8623841951",
      "Call tel:%2B18623841951;ext=55", "https://api.whatsapp.com/send?phone=18623841951&text=ref1"])
      expect(mentionsRetiredLine(text)).toBe(true);
    for (const text of [null, "File 1951", "Call (202) 555-1951", "Applicant phone ending in 1951", "STOP to opt out."])
      expect(mentionsRetiredLine(text)).toBe(false);
  });

  it("uses email-only branding by default and safely reads older settings", () => {
    const saved = Object.freeze({ support_phone: "+1 (862) 384-1951", support_email: "", company_name: "Example" });
    expect(defaultBlueprintBranding()).toMatchObject({support_phone:"", support_email:QC_SUPPORT_EMAIL});
    expect(defaultBlueprintBranding(saved)).toMatchObject({support_phone:"", support_email:QC_SUPPORT_EMAIL, company_name:"Example"});
    expect(saved.support_phone).toBe("+1 (862) 384-1951");
    const other = {support_phone:"800-555-0100", support_email:"help@example.test"};
    expect(defaultBlueprintBranding(other)).toMatchObject(other);
  });

  it("permits email-only PDFs and blocks re-entry of a retired number", () => {
    const markup = (phone: string) => renderToStaticMarkup(createElement(BlueprintBrandingSection, {
      value:{...defaultBlueprintBranding(), support_phone:phone}, canEdit:true, dirty:true, saving:false,
      onSave:()=>{}, onChange:()=>{},
    }));
    const empty = markup("");
    expect(empty).toContain("Contact details complete");
    expect(empty).not.toMatch(/1951|WhatsApp|<button[^>]*disabled/);
    const blocked = markup("862.384.1951");
    expect(blocked).toContain("This line is retired.");
    expect(blocked).toMatch(/<button[^>]*disabled/);
  });
});
