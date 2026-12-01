export type RequestedProgramNames = {
  requested_program_names?: string[] | null;
  requested_program_name?: string | null;
};

export function requestedProgramLabel(file: RequestedProgramNames): string {
  return file.requested_program_names?.join(" · ") || file.requested_program_name || "";
}
