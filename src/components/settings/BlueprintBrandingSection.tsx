"use client";

import { Btn, Callout, CellChip, Field, Input, Panel } from "@/components/ds";
import { contactPhone, isRetiredLine, QC_SUPPORT_EMAIL } from "@/lib/qcContact";
import type { BlueprintBrandingSettings } from "@/lib/types";

export function defaultBlueprintBranding(saved?: Partial<BlueprintBrandingSettings>): BlueprintBrandingSettings {
  return { company_name: "Qualified Commercial LLC", address_line1: "275 Huyler St",
    address_line2: "Hackensack, NJ 07606", ...saved,
    support_email: saved?.support_email?.trim() || QC_SUPPORT_EMAIL,
    support_phone: contactPhone(saved?.support_phone) };
}

export function BlueprintBrandingSection({ value, onChange, canEdit, dirty, onSave, saving }: {
  value: BlueprintBrandingSettings; onChange: (value: BlueprintBrandingSettings) => void;
  canEdit: boolean; dirty: boolean; onSave: () => void; saving: boolean;
}) {
  const retired = isRetiredLine(value.support_phone);
  const complete = Boolean(value.company_name.trim() && value.address_line1.trim() && value.address_line2.trim() && value.support_email.trim() && !retired);
  return <Panel title="Blueprint PDF branding" sub="The firm identity and contact details included in personalized client and accountant PDFs.">
    <div className="grid"><div className="row"><CellChip tone={complete ? "ok" : "warn"}>{complete ? "Contact details complete" : "Contact details incomplete"}</CellChip><span className="sub">Generated PDFs keep the branding saved when that version was created.</span></div>
      {retired ? <Callout tone="warn">This line is retired. Clear the phone field or enter a separately verified QC support number.</Callout>
        : <p className="sub">Only use a verified QC support number. Leave it blank for email support only.</p>}
      <fieldset disabled={!canEdit || saving} className="grid">
        <div className="fldgrid two">{([
          ["company_name", "Company name", "text"], ["support_phone", "Support phone (optional)", "tel"],
          ["address_line1", "Office address", "text"], ["address_line2", "City, state and ZIP", "text"],
          ["support_email", "Support email", "email"],
        ] as const).map(([key, label, type]) => <Field key={key} label={label}><Input aria-label={label} type={type} value={value[key]} onChange={(event) => onChange({ ...value, [key]: event.target.value })} maxLength={key === "support_phone" ? 50 : 180} /></Field>)}</div>
        <p className="sub">The blueprint uses the QC logo supplied with the PDF renderer. Tax returns and bank source documents stay private; branding changes apply to newly generated PDFs.</p>
        <div className="row"><Btn variant="pri" disabled={!canEdit || !dirty || saving || retired} onClick={onSave}>{saving ? "Saving…" : "Save blueprint branding"}</Btn><a href="/settings?section=funding_programs">Review blueprint configuration</a></div>
      </fieldset>
    </div>
  </Panel>;
}
