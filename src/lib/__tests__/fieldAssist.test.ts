import { createElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FieldAttribution } from "@/components/file/FileAcquisition";
import { FieldIdentity } from "@/components/room/FieldIdentity";

describe("Field Desk in Funding", () => {
  it("keeps assists separate from acquisition and keeps referral details off the compact row", () => {
    expect(render(createElement(FieldAttribution, { assist: null }))).toBe("");
    const assist = { rep_name: "Alex Lee", campaign:"North", referral:"Ref-1", program_key:"small_business_ez_term", room_text:"requested" };
    const compact = render(createElement(FieldAttribution, { assist }));
    expect(compact).toContain("Alex Lee · EZ Term");
    expect(compact).not.toContain("Ref-1");
    const detail = render(createElement(FieldAttribution, { assist, detail:true }));
    expect(detail).toContain("Campaign North · Referral Ref-1 · Room text requested");
    expect(detail).not.toContain("Room text sent");
  });
  it.each([true,false])("requires the applicant to choose an ID before showing a camera (es=%s)", es => {
    const form = render(createElement(FieldIdentity, { es, onPhoto: () => undefined }));
    expect(form).toContain(es ? "Seleccione su identificación" : "Select your ID");
    for (const name of ["drivers-license","state-id","passport"]) expect(form).toContain(name);
    expect(form).not.toContain('type="file"');
  });
});
