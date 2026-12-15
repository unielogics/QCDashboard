import { Field, Select } from "@/components/ds";

type Props = { value: boolean | null; onChange: (value: boolean | null) => void };

export function FundingProgramUccField({ value, onChange }: Props) {
  return (
    <Field label="UCC filing for new loans" hint="Each included loan uses this setting for planning. Staff handle filings separately.">
      <Select
        aria-label="UCC filing for new loans"
        value={value === null ? "" : value ? "yes" : "no"}
        onChange={event => onChange(event.target.value === "" ? null : event.target.value === "yes")}
      >
        <option value="">Not set</option>
        <option value="yes">Plan a new UCC filing</option>
        <option value="no">No new UCC filing</option>
      </Select>
    </Field>
  );
}
