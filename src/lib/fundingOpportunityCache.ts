import type { QueryClient } from "@tanstack/react-query";

/** Financial writes change the stored signal; lists must not retain an old green result. */
export function invalidateFundingOpportunityCaches(client: QueryClient, profileId?: string | null) {
  void client.invalidateQueries({ queryKey: ["operator-files"] });
  void client.invalidateQueries({ queryKey: ["operator-file"] });
  void client.invalidateQueries({ predicate: query => query.queryKey[0] === "funding-opportunity" && (!profileId || query.queryKey.includes(profileId)) });
}
