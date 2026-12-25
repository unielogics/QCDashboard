import { describe, expect, it } from "vitest";
import {
  FUNDING_AI_DISCLOSURE,
  FUNDING_AI_DISCLOSURE_ES,
  PRIVACY_POLICY,
  PRIVACY_POLICY_ES,
  TERMS_AND_CONDITIONS,
  TERMS_AND_CONDITIONS_ES,
  type LegalDocument,
} from "@/lib/legal";

function rows(document: LegalDocument) {
  return [
    document.title,
    document.preamble ?? "",
    ...document.sections.flatMap(section => [section.heading ?? "", ...section.paragraphs]),
  ];
}

function preserved(text: string) {
  const names = /Qualified Commercial LLC|Qualified Commercial|QualifiedCommercial|Plaid, Inc\.|Meta\/Facebook|Google Ads|AWS End User Messaging|Twilio/g;
  const instructions = /support@qualifiedcommercial\.com|https:\/\/(?:plaid\.com\/legal\/#end-user-privacy-policy|my\.plaid\.com)|\b(?:STOP|HELP|CVV\/CVC|210)\b/g;
  return [...(text.match(names) ?? []), ...(text.match(instructions) ?? [])].sort();
}

describe("Spanish legal notices", () => {
  it.each([
    { en: PRIVACY_POLICY, es: PRIVACY_POLICY_ES, title: "Política de privacidad y Aviso de privacidad financiera" },
    { en: TERMS_AND_CONDITIONS, es: TERMS_AND_CONDITIONS_ES, title: "Términos y condiciones" },
    {
      en: FUNDING_AI_DISCLOSURE,
      es: FUNDING_AI_DISCLOSURE_ES,
      title: "Divulgación sobre financiamiento, IA, comunicaciones y la plataforma",
    },
  ])("translates every heading and paragraph and preserves instructions in $title", ({ en, es, title }) => {
    expect(es.title).toBe(title);
    expect(es.sections.map(section => section.paragraphs.length)).toEqual(
      en.sections.map(section => section.paragraphs.length),
    );
    const english = rows(en);
    const spanish = rows(es);
    spanish.forEach((line, index) => {
      expect(line.trim()).not.toBe("");
      expect(line).not.toEqual(english[index]);
      expect(line).not.toMatch(/\b(?:AI|funding|underwriting|disclosure|retargeting|pipeline|plomo|subescritura|calificad[oa]commercial)\b|comercial calificad[oa]|agente, agente/i);
      expect(preserved(line)).toEqual(preserved(english[index]));
    });
    const prose = spanish.join("\n");
    expect(prose).toContain("evaluación crediticia");
    expect(prose).toContain("posibles clientes");
    expect(prose).toContain("El consentimiento SMS es opcional");
    expect(prose).toMatch(/\bSTOP\b/);
    expect(prose).toMatch(/\bHELP\b/);
  });

  it("keeps the credit, liability and arbitration qualifications", () => {
    const disclosure = rows(FUNDING_AI_DISCLOSURE_ES).join("\n");
    expect(disclosure).toContain("puede afectar el puntaje crediticio");
    expect(disclosure).toContain("requiere una autorización por separado");
    const terms = rows(TERMS_AND_CONDITIONS_ES).join("\n");
    expect(terms).toContain("tres meses anteriores al hecho");
    expect(terms).toContain("cien dólares si no pagó monto alguno");
    expect(terms).toContain("arbitraje individual vinculante");
    expect(terms).toContain("American Arbitration Association");
  });
});
