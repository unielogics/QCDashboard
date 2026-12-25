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
    { en: PRIVACY_POLICY, es: PRIVACY_POLICY_ES, version: PRIVACY_VERSION, revision: "1.3.1" },
    { en: TERMS_AND_CONDITIONS, es: TERMS_AND_CONDITIONS_ES, version: TERMS_VERSION, revision: "1.2.1" },
    { en: FUNDING_AI_DISCLOSURE, es: FUNDING_AI_DISCLOSURE_ES, version: DISCLOSURE_VERSION, revision: "1.2.1" },
  ])("publishes the current revision and address in both languages for $en.title", ({ en, es, version, revision }) => {
    expect(version).toBe("2026-12-25T22:18:28Z");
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

  it.each([
    {
      privacy: PRIVACY_POLICY,
      terms: TERMS_AND_CONDITIONS,
      disclosure: FUNDING_AI_DISCLOSURE,
      transactional: "an unchecked transactional SMS control",
      marketing: "a separate unchecked control specific to marketing messages",
      independent: "Selecting the Customer Care control does not select the marketing control.",
      noEnrollment: "None of those actions, by itself, enrolls a user in SMS/text messages.",
      optional: "SMS consent is optional",
    },
    {
      privacy: PRIVACY_POLICY_ES,
      terms: TERMS_AND_CONDITIONS_ES,
      disclosure: FUNDING_AI_DISCLOSURE_ES,
      transactional: "un control de SMS transaccional sin marcar",
      marketing: "un control separado y sin marcar específico para esos mensajes",
      independent: "Seleccionar el control de Atención al Cliente no selecciona el control de mercadotecnia.",
      noEnrollment: "Ninguna de esas acciones, por sí sola, inscribe a un usuario en mensajes SMS/de texto.",
      optional: "El consentimiento SMS es opcional",
    },
  ])("distinguishes account and marketing texts across the notices for $terms.title", (copy) => {
    const privacy = copy.privacy.sections[7].paragraphs;
    expect(privacy[1]).toContain(copy.transactional);
    expect(privacy[2]).toContain(copy.marketing);
    expect(copy.terms.sections[6].paragraphs[1]).toContain(copy.independent);
    expect(copy.disclosure.sections[6].paragraphs[0]).toContain(copy.noEnrollment);
    for (const doc of [copy.privacy, copy.terms, copy.disclosure]) {
      const section = doc.sections.find(({ heading }) => heading?.startsWith("7. "));
      expect(section?.paragraphs.join(" ")).toContain(copy.optional);
    }
  });
});
