import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { partnerDraftTaskCall } from "../partnerDraftTask";
const actor = { id: "partner", role: "dealer_partner", referral_partner_company_id: "firm-one", referral_partner_company_admin: true }, scope = "clerk:partner:session";
const fixture = () => { const client = new QueryClient(); client.setQueryData(["auth-me", scope], actor); return { client, viewer: { authReady: true, authScope: scope, data: actor } }; };
describe("session-owned partner draft writes", () => {
  it("returns only a result belonging to the current canonical firm permissions", async () => {
    const { client, viewer } = fixture(), api = vi.fn(async <T,>() => ({ id: "draft-one" }) as T), call = partnerDraftTaskCall(api as Parameters<typeof partnerDraftTaskCall>[0], client, viewer);
    await expect(call("/partner-workspace/application-drafts", { method: "POST" })).resolves.toEqual({ id: "draft-one" }); expect(api).toHaveBeenCalledOnce();
  });
  it("does not send when firm or administrator authority changed before starting", async () => {
    const { client, viewer } = fixture(), api = vi.fn(), call = partnerDraftTaskCall(api as Parameters<typeof partnerDraftTaskCall>[0], client, viewer);
    client.setQueryData(["auth-me", scope], { ...actor, referral_partner_company_admin: false });
    await expect(call("/draft", { method: "POST" })).rejects.toMatchObject({ status: 403 }); expect(api).not.toHaveBeenCalled();
  });
  it("aborts a pending request on same-session firm transfer and discards its late result", async () => {
    const { client, viewer } = fixture(); let release!: () => void, signal: AbortSignal | undefined;
    const held = new Promise<void>(resolve => { release = resolve; }), api = vi.fn(async <T,>(_path: string, options?: RequestInit) => { signal = options?.signal as AbortSignal; await held; return { id: "old-firm-draft" } as T; });
    const result = partnerDraftTaskCall(api as Parameters<typeof partnerDraftTaskCall>[0], client, viewer)("/draft", { method: "PATCH" });
    client.setQueryData(["auth-me", scope], { ...actor, referral_partner_company_id: "firm-two" }); expect(signal?.aborted).toBe(true); release(); await expect(result).rejects.toMatchObject({ status: 403 });
  });
  it("cleared authentication and role downgrade cannot authorize a delayed write", async () => {
    for (const replacement of [undefined, { ...actor, role: "client" }]) {
      const { client, viewer } = fixture(), api = vi.fn(), call = partnerDraftTaskCall(api as Parameters<typeof partnerDraftTaskCall>[0], client, viewer);
      if (replacement) client.setQueryData(["auth-me", scope], replacement); else client.removeQueries({ queryKey: ["auth-me", scope], exact: true });
      await expect(call("/draft", { method: "POST" })).rejects.toMatchObject({ status: 403 }); expect(api).not.toHaveBeenCalled();
    }
  });
  it("honors session cancellation without inventing a successful receipt", async () => {
    const { client, viewer } = fixture(), controller = new AbortController(), api = vi.fn(); controller.abort();
    await expect(partnerDraftTaskCall(api as Parameters<typeof partnerDraftTaskCall>[0], client, viewer)("/draft", { method: "POST", signal: controller.signal })).rejects.toMatchObject({ status: 403 }); expect(api).not.toHaveBeenCalled();
  });
});
