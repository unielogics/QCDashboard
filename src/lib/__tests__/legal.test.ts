import { describe, expect, it } from "vitest";
import {
  DISCLOSURE_VERSION,
  FUNDING_AI_DISCLOSURE,
  FUNDING_AI_DISCLOSURE_ES,
  PRIVACY_POLICY,
  PRIVACY_POLICY_ES,
  PRIVACY_VERSION,
  TERMS_AND_CONDITIONS,
  TERMS_AND_CONDITIONS_ES,
  TERMS_VERSION,
} from "@/lib/legal";

const address = "275 Huyler St, Hackensack, NJ 07606";
const email = "support@qualifiedcommercial.com";

describe("platform documents", () => {
  it.each([
    { en: PRIVACY_POLICY, es: PRIVACY_POLICY_ES, version: PRIVACY_VERSION, revision: "1.3" },
    { en: TERMS_AND_CONDITIONS, es: TERMS_AND_CONDITIONS_ES, version: TERMS_VERSION, revision: "1.2" },
    { en: FUNDING_AI_DISCLOSURE, es: FUNDING_AI_DISCLOSURE_ES, version: DISCLOSURE_VERSION, revision: "1.2" },
  ])("publishes the current revision and address in both languages for $en.title", ({ en, es, version, revision }) => {
    expect(version).toBe("2026-12-25");
    expect(en.effectiveDate).toBe("December 25, 2026");
    expect(es.effectiveDate).toBe("25 de diciembre de 2026");
    expect(en.preamble).toContain(`Mailing address: ${address}. Contact: ${email}. Version ${revision}.`);
    expect(es.preamble).toContain(`Dirección postal: ${address}. Contacto: ${email}. Versión ${revision}.`);
    for (const doc of [en, es]) {
      const contact = doc.sections.at(-1)?.paragraphs.join(" ");
      expect(contact).toContain(`Qualified Commercial LLC, ${address}`);
      expect(contact).toContain(email);
      expect(doc.preamble).not.toMatch(/approved by|aprobada por/i);
    }
  });

  it.each([
    {
      doc: PRIVACY_POLICY,
      record: "Bank connection authorization records",
      optional: "optional",
      access: "read-only",
      refresh: "thirty days",
      disconnect: "disconnect",
      retention: "Data Retention",
    },
    {
      doc: PRIVACY_POLICY_ES,
      record: "Registros de autorización de conexión bancaria",
      optional: "opcional",
      access: "solo lectura",
      refresh: "treinta días",
      disconnect: "desconectemos",
      retention: "Retención de datos",
    },
  ])("explains optional bank access and how to disconnect in $doc.title", (copy) => {
    const { sections } = copy.doc;
    expect(sections[2].paragraphs[2]).toContain("Plaid Assets");
    expect(sections[2].paragraphs[3]).toContain(copy.record);
    expect(sections[5].paragraphs[4]).toContain("https://plaid.com/legal/#end-user-privacy-policy");
    const bank = sections[6].paragraphs;
    expect(bank[4]).toContain(copy.optional);
    expect(bank[4]).toContain("Plaid Statements");
    expect(bank[5]).toContain(copy.access);
    expect(bank[5]).toContain("210");
    expect(bank[5]).toMatch(/twenty-four months|veinticuatro meses/);
    expect(bank[6]).toContain(copy.refresh);
    expect(bank[6]).toContain("https://my.plaid.com");
    expect(bank[7]).toContain(copy.disconnect);
    expect(bank[7]).toContain(email);
    expect(bank[7]).toContain(copy.retention);
  });
});
