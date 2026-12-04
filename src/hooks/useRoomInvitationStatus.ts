"use client";

import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { useAuthedApi } from "@/hooks/useApi";

export type RoomInvitationStatus = {
  profileId: string;
  authScope: string;
  can_resend: boolean;
  client_has_signed_in: boolean;
  recipient_email: string | null;
  room_available: boolean | null;
  unavailable_reason: string | null;
};

/** Eligibility is a scoped read. Only an explicit, separately guarded action sends an invitation. */
export function useRoomInvitationStatus({ profileId, enabled, authScope, authReady }: {
  profileId: string | null; enabled: boolean; authScope: string | null; authReady: boolean;
}) {
  const api = useAuthedApi();
  const allowed = enabled && authReady && Boolean(profileId && authScope);
  const scope = allowed ? `${authScope}:${profileId}` : null;
  const active = useRef(scope); active.current = scope;
  useEffect(() => {
    active.current = scope;
    return () => { if (active.current === scope) active.current = null; };
  }, [scope]);
  const query = useQuery({
    queryKey: ["room-invitation", authScope, profileId],
    enabled: allowed,
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }): Promise<RoomInvitationStatus> => {
      let value: Record<string, unknown>;
      try {
        value = await api<Record<string, unknown>>(`/application-profiles/${profileId}/room/invitation`, { signal });
      } catch (error) {
        // Compatibility with older APIs that returned a conflict for an absent room.
        // It is a terminal capability answer, never permission to create or send a link.
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        value = { can_resend: false, room_available: false, unavailable_reason: error.message };
      }
      if (signal.aborted || active.current !== scope) throw new DOMException("Invitation access changed.", "AbortError");
      const email = typeof value.recipient_email === "string" ? value.recipient_email.trim() || null : null;
      const signedIn = value.client_has_signed_in === true;
      const roomAvailable = typeof value.room_available === "boolean" ? value.room_available : null;
      return {
        profileId: profileId!, authScope: authScope!,
        can_resend: value.can_resend === true && Boolean(email) && roomAvailable !== false && !signedIn,
        client_has_signed_in: signedIn, recipient_email: email,
        room_available: roomAvailable,
        unavailable_reason: typeof value.unavailable_reason === "string" ? value.unavailable_reason : null,
      };
    },
  });
  const data = allowed && !query.isError && query.data?.profileId === profileId && query.data.authScope === authScope ? query.data : undefined;
  return {
    ...query,
    data,
    refetch: () => allowed && active.current === scope ? query.refetch() : Promise.resolve(undefined),
  };
}
