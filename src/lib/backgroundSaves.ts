export type BackgroundSaveStatus = "saving" | "refreshing" | "success" | "save_error" | "saved_needs_refresh";

export type BackgroundSaveTask<T = unknown, C = unknown> = {
  id: string;
  entityKey: string;
  profileId: string;
  label: string;
  context: C;
  reviewHref?: string;
  status: BackgroundSaveStatus;
  acknowledgement?: T;
  hasAcknowledgement: boolean;
  error: string | null;
  retryable: boolean;
  dismissed: boolean;
  createdAt: number;
  updatedAt: number;
};

export type BackgroundSaveSpec<T, C = unknown> = {
  /** The original write's idempotency UUID; retry never replaces this closure. */
  id: string;
  entityKey: string;
  profileId: string;
  label: string;
  context: C;
  reviewHref?: string;
  save: (signal: AbortSignal) => Promise<T>;
  refresh: (acknowledgement: T, signal: AbortSignal) => Promise<void>;
  onAcknowledged?: (acknowledgement: T, signal: AbortSignal) => void | Promise<void>;
};

export type BackgroundSaveOutcome<T = unknown> = {
  status: "success" | "save_error" | "saved_needs_refresh" | "cancelled";
  acknowledgement?: T;
  error?: unknown;
};
export type BackgroundSaveHandle<T = unknown> = { id: string; completion: Promise<BackgroundSaveOutcome<T>> };

type InternalTask = {
  record: BackgroundSaveTask;
  spec: BackgroundSaveSpec<unknown>;
  controller: AbortController;
  handle: BackgroundSaveHandle;
  acknowledgedCallbackDone: boolean;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "The change could not be saved. Review the original draft before retrying.";
}

function retryableWrite(error: unknown): boolean {
  const status = error && typeof error === "object" && "status" in error ? Number(error.status) : null;
  return status == null || !Number.isFinite(status) || status === 0 || status === 408 || status === 429 || status >= 500;
}

function blocksFinancialView(task: BackgroundSaveTask): boolean {
  return task.status === "saving" || task.status === "refreshing" || task.status === "saved_needs_refresh" || task.status === "save_error" && task.retryable;
}

/** Session-owned writes outlive editors, but never their signed-in session. */
export class BackgroundSaveStore {
  private entries = new Map<string, InternalTask>();
  private listeners = new Set<() => void>();
  private snapshot: readonly BackgroundSaveTask[] = [];
  private active = true;
  private disposed = false;

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => this.listeners.delete(listener); };
  getSnapshot = () => this.snapshot;
  activate = () => { if (!this.disposed) this.active = true; };
  deactivate = () => { this.active = false; };

  private current(task: InternalTask): boolean {
    return this.active && !this.disposed && !task.controller.signal.aborted && this.entries.get(task.record.id) === task;
  }

  private publish(task: InternalTask, patch: Partial<BackgroundSaveTask>) {
    if (!this.current(task)) return;
    task.record = { ...task.record, ...patch, updatedAt: Date.now() };
    this.snapshot = [...this.entries.values()].map(entry => entry.record);
    this.listeners.forEach(listener => listener());
  }

  start = <T, C>(spec: BackgroundSaveSpec<T, C>): BackgroundSaveHandle<T> => {
    if (!this.active || this.disposed) return { id: spec.id, completion: Promise.resolve({ status: "cancelled" }) };
    const existing = this.entries.get(spec.id);
    if (existing) return existing.handle as BackgroundSaveHandle<T>;
    if (!spec.id || !spec.entityKey || !spec.profileId) throw new Error("A save requires its original request, entity and file identity.");
    if ([...this.entries.values()].some(entry => entry.record.entityKey === spec.entityKey && blocksFinancialView(entry.record))) throw new Error("Confirm the pending save for this item before starting a new change.");
    this.entries.forEach(entry => {
      if (entry.record.entityKey === spec.entityKey && entry.record.status === "save_error" && !entry.record.retryable) entry.record = { ...entry.record, dismissed: true };
    });
    const now = Date.now();
    const task: InternalTask = {
      record: { id: spec.id, entityKey: spec.entityKey, profileId: spec.profileId, label: spec.label, context: spec.context, reviewHref: spec.reviewHref, status: "saving", hasAcknowledgement: false, error: null, retryable: false, dismissed: false, createdAt: now, updatedAt: now },
      spec: spec as BackgroundSaveSpec<unknown>, controller: new AbortController(), acknowledgedCallbackDone: false,
      handle: { id: spec.id, completion: Promise.resolve({ status: "cancelled" }) },
    };
    this.entries.set(spec.id, task);
    this.publish(task, {});
    task.handle = { id: spec.id, completion: this.performSave(task) };
    return task.handle as BackgroundSaveHandle<T>;
  };

  private async performSave(task: InternalTask): Promise<BackgroundSaveOutcome> {
    let acknowledgement: unknown;
    try {
      acknowledgement = await task.spec.save(task.controller.signal);
    } catch (error) {
      if (!this.current(task)) return { status: "cancelled" };
      this.publish(task, { status: "save_error", error: errorMessage(error), retryable: retryableWrite(error) });
      return { status: "save_error", error };
    }
    if (!this.current(task)) return { status: "cancelled" };
    this.publish(task, { status: "refreshing", acknowledgement, hasAcknowledgement: true, error: null, retryable: false });
    return this.performRefresh(task);
  }

  private async performRefresh(task: InternalTask): Promise<BackgroundSaveOutcome> {
    const acknowledgement = task.record.acknowledgement;
    try {
      if (!task.acknowledgedCallbackDone) {
        if (!this.current(task)) return { status: "cancelled" };
        await task.spec.onAcknowledged?.(acknowledgement, task.controller.signal);
        task.acknowledgedCallbackDone = true;
      }
      if (!this.current(task)) return { status: "cancelled" };
      await task.spec.refresh(acknowledgement, task.controller.signal);
      if (!this.current(task)) return { status: "cancelled" };
      this.publish(task, { status: "success", error: null, retryable: false });
      return { status: "success", acknowledgement };
    } catch (error) {
      if (!this.current(task)) return { status: "cancelled" };
      this.publish(task, { status: "saved_needs_refresh", error: errorMessage(error), retryable: false });
      return { status: "saved_needs_refresh", acknowledgement, error };
    }
  }

  retrySave = (id: string): BackgroundSaveHandle | undefined => {
    const task = this.entries.get(id);
    if (!task || !this.current(task) || task.record.status !== "save_error" || !task.record.retryable || task.record.hasAcknowledgement) return undefined;
    task.controller = new AbortController();
    this.publish(task, { status: "saving", error: null, dismissed: false, retryable: false });
    task.handle = { id, completion: this.performSave(task) };
    return task.handle;
  };

  retryRefresh = (id: string): BackgroundSaveHandle | undefined => {
    const task = this.entries.get(id);
    if (!task || !this.current(task) || task.record.status !== "saved_needs_refresh" || !task.record.hasAcknowledgement) return undefined;
    task.controller = new AbortController();
    this.publish(task, { status: "refreshing", error: null, dismissed: false });
    task.handle = { id, completion: this.performRefresh(task) };
    return task.handle;
  };

  findLatest = <T = unknown, C = unknown>(entityKey: string): BackgroundSaveTask<T, C> | undefined => {
    return [...this.snapshot].reverse().find(task => task.entityKey === entityKey) as BackgroundSaveTask<T, C> | undefined;
  };
  isPendingProfile = (profileId: string) => this.snapshot.some(task => task.profileId === profileId && blocksFinancialView(task));
  dismiss = (id: string) => { const task = this.entries.get(id); if (task && !blocksFinancialView(task.record)) this.publish(task, { dismissed: true }); };

  dispose = () => {
    this.active = false;
    this.disposed = true;
    this.entries.forEach(task => task.controller.abort());
    this.entries.clear();
    this.snapshot = [];
    this.listeners.clear();
  };
}
