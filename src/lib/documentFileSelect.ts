export type DocumentFileOrder = "newest" | "oldest";
export type DocumentFileOption = {
  id: string;
  fileName: string;
  uploadedAt?: string | null;
  meta?: string | null;
  disabled?: boolean;
  contentType?: string | null;
  contentHash?: string | null;
  bucketId?: string | null;
  previewPath?: string | null;
  sizeBytes?: number | null;
};

export function documentFileTimestamp(value?: string | null): number | null {
  if (!value?.trim()) return null;
  const day = value.match(/^(\d{4}-\d{2}-\d{2})(?:[Tt ]|$)/)?.[1];
  const date = day ? new Date(`${day}T00:00:00.000Z`) : null;
  if (!day || !date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Filter filenames only. Missing dates stay last in both orders; ties retain source order. */
export function documentFileOptions<T extends DocumentFileOption>(options: readonly T[], query = "", order: DocumentFileOrder = "newest"): T[] {
  const search = query.trim().toLowerCase();
  return options.map((option, index) => ({ option, index, date: documentFileTimestamp(option.uploadedAt) }))
    .filter(({ option }) => !search || option.fileName.toLowerCase().includes(search))
    .sort((a, b) => {
      if (a.date === null || b.date === null) return a.date === b.date ? a.index - b.index : a.date === null ? 1 : -1;
      return (order === "newest" ? b.date - a.date : a.date - b.date) || a.index - b.index;
    }).map(({ option }) => option);
}

export function documentFileUploadLabel(value?: string | null): string {
  const timestamp = documentFileTimestamp(value);
  return timestamp === null ? "Upload date unavailable" : `Uploaded ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).format(timestamp)}`;
}
