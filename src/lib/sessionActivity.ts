/** Private, bounded activity for this signed-in browser session only. */
export type SessionActivity = {
  id: string; title: string; body: string; href: string | null;
  profileId?: string; intakeId?: string; createdAt: number; readAt: number | null;
};
export type SessionActivityInput = Omit<SessionActivity, "createdAt" | "readAt" | "href"> & { href?: string | null; createdAt?: number };
export const MAX_SESSION_ACTIVITIES = 100;
const MAX_SEEN_IDS = 500;
export function activityPath(value: string | null | undefined): string | null {
  if (!value?.startsWith("/") || value.startsWith("//") || /[\\\r\n]/.test(value)) return null;
  try { const parsed = new URL(value, "https://session.invalid"); return parsed.origin === "https://session.invalid" ? parsed.pathname + parsed.search + parsed.hash : null; } catch { return null; }
}
export class SessionActivityStore {
  private records: readonly SessionActivity[] = [];
  private seen = new Set<string>();
  private listeners = new Set<() => void>();
  private active = true;
  private disposed = false;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.records;
  activate = () => { if (!this.disposed) this.active = true; };
  deactivate = () => { this.active = false; };
  private publish(records: readonly SessionActivity[]) {
    this.records = records;
    this.listeners.forEach(listener => listener());
  }
  add = (input: SessionActivityInput): boolean => {
    if (!this.active || this.disposed || !input.id || this.seen.has(input.id)) return false;
    this.seen.add(input.id);
    while (this.seen.size > MAX_SEEN_IDS) this.seen.delete(this.seen.values().next().value!);
    this.publish([{ ...input, title: input.title.slice(0, 180), body: input.body.slice(0, 1000),
      href: activityPath(input.href), createdAt: Number.isFinite(input.createdAt) ? input.createdAt! : Date.now(), readAt: null },
      ...this.records].slice(0, MAX_SESSION_ACTIVITIES));
    return true;
  };
  markRead = (id: string, read = true) => {
    if (!this.active || this.disposed) return;
    this.publish(this.records.map(item => item.id === id ? { ...item, readAt: read ? item.readAt ?? Date.now() : null } : item));
  };
  markAllRead = () => {
    if (!this.active || this.disposed) return;
    const now = Date.now();
    this.publish(this.records.map(item => item.readAt !== null ? item : { ...item, readAt: now }));
  };
  dismiss = (id: string) => {
    if (this.active && !this.disposed) this.publish(this.records.filter(item => item.id !== id));
  };
  dispose = () => { this.active = false; this.disposed = true; this.records = []; this.seen.clear(); this.listeners.clear(); };
}
