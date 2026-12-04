import { describe, expect, it, vi } from "vitest";
import { MAX_SESSION_ACTIVITIES, SessionActivityStore, activityPath } from "../sessionActivity";
import { FileWorkspaceExitGuards } from "../fileWorkspace";

const item = (id: string) => ({ id, title: "Changes saved", body: "Drafts stay unchanged", href: "/files/file-a/workspace?tool=coverage", profileId: "profile-a" });
describe("session saved activity", () => {
  it("keeps an unread alert after the transient notice ends and supports read, unread and dismiss", () => {
    const store = new SessionActivityStore();
    expect(store.add(item("event-1"))).toBe(true);
    expect(store.getSnapshot()[0].readAt).toBeNull();
    store.markRead("event-1"); expect(store.getSnapshot()[0].readAt).not.toBeNull();
    store.markRead("event-1", false); expect(store.getSnapshot()[0].readAt).toBeNull();
    store.markAllRead(); expect(store.getSnapshot()[0].readAt).not.toBeNull();
    store.dismiss("event-1"); expect(store.getSnapshot()).toEqual([]);
    expect(store.add(item("event-1"))).toBe(false);
  });
  it("deduplicates IDs and caps retained private rows", () => {
    const store = new SessionActivityStore();
    for (let i = 0; i < 120; i++) store.add(item("event-" + i));
    expect(store.getSnapshot()).toHaveLength(MAX_SESSION_ACTIVITIES);
    expect(store.getSnapshot()[0].id).toBe("event-119");
    expect(store.add(item("event-119"))).toBe(false);
    store.dismiss("event-119"); expect(store.add(item("event-119"))).toBe(false);
  });
  it("clears all private rows and suppresses late old-session writes after disposal", () => {
    const old = new SessionActivityStore(); old.add(item("private"));
    old.deactivate(); expect(old.add(item("late"))).toBe(false);
    old.dispose(); expect(old.getSnapshot()).toEqual([]);
    old.activate(); expect(old.add(item("later"))).toBe(false);
    const next = new SessionActivityStore(); expect(next.getSnapshot()).toEqual([]);
    expect(next.add(item("new-account"))).toBe(true);
  });
  it.each(["https://elsewhere.test", "//elsewhere.test", "/\\elsewhere.test", "/file\r\nbad", "javascript:alert(1)"])("rejects unsafe destinations %s", value => expect(activityPath(value)).toBeNull());
});
describe("mounted workspace exit guards", () => {
  it("retains both mounted tools and awaits every flush", async () => {
    const registry = new FileWorkspaceExitGuards(), order: string[] = [];
    let release!: () => void;
    const wait = new Promise<void>(resolve => { release = resolve; });
    registry.register("session:file", async () => { order.push("forms"); await wait; });
    registry.register("session:file", async () => { order.push("operating"); });
    const done = registry.exit("session:file", () => true);
    expect(order).toEqual(["forms"]); release();
    expect(await done).toBe(true); expect(order).toEqual(["forms", "operating"]);
  });
  it("allows individual cleanup without discarding another mounted tool's guard", async () => {
    const registry = new FileWorkspaceExitGuards(), first = vi.fn(async () => {}), second = vi.fn(async () => {});
    const remove = registry.register("file", first); registry.register("file", second);
    remove(); expect(await registry.exit("file", () => true)).toBe(true);
    expect(first).not.toHaveBeenCalled(); expect(second).toHaveBeenCalledOnce();
  });
  it("rejects navigation when any flush fails, while flushing the remaining same-scope tools", async () => {
    const registry = new FileWorkspaceExitGuards(), second = vi.fn(async () => {});
    registry.register("file", async () => { throw new Error("Unsaved source changed"); }); registry.register("file", second);
    expect(await registry.exit("file", () => true)).toBe(false); expect(second).toHaveBeenCalledOnce();
  });
  it("stops when the account/file changes during a flush and never runs old or other-file guards", async () => {
    const registry = new FileWorkspaceExitGuards(), old = vi.fn(async () => {}), other = vi.fn(async () => {});
    let current = true;
    registry.register("file", async () => { current = false; }); registry.register("file", old); registry.register("other", other);
    expect(await registry.exit("file", () => current)).toBe(false);
    expect(old).not.toHaveBeenCalled(); expect(other).not.toHaveBeenCalled();
    registry.clear("file"); expect(await registry.exit("file", () => true)).toBe(true);
  });
});
