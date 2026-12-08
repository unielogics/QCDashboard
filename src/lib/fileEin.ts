export type FileEin = {
  ein: string | null;
  source: "manual" | "file" | null;
  source_label: string | null;
  conflict: boolean;
};

/** Blank explicitly removes an EIN; other tax identifier formats are rejected. */
export function normalizeEin(value: string): string | null | undefined {
  const clean = value.trim();
  if (!clean) return null;
  if (!/^(?:\d{9}|\d{2}-\d{7})$/.test(clean)) return undefined;
  const digits = clean.replace("-", "");
  return /^0{9}$/.test(digits) ? undefined : digits;
}

export function formatEin(value: string | null | undefined): string {
  const digits = normalizeEin(value ?? "");
  return digits ? `${digits.slice(0, 2)}-${digits.slice(2)}` : "";
}
