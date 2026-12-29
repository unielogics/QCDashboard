import { describe, expect, it } from "vitest";
import { mobileNavigation } from "../mobileNavigation";
import { NAV_BY_ROLE } from "../nav.config";

describe("Funding bottom navigation", () => {
  for (const [role, nav] of Object.entries(NAV_BY_ROLE)) {
    it(`keeps every authorized ${role} destination reachable and respects Gmail access`, () => {
      for (const connected of [false, true]) {
        const { items, overflow } = mobileNavigation(nav, connected);
        expect(items.length).toBeLessThanOrEqual(4);
        const allowed = nav.groups.flatMap(group => group.items)
          .filter(item => connected || item.requires !== "gmail");
        expect([...items, ...overflow.flatMap(group => group.items)].map(item => item.href))
          .toEqual([...new Set(allowed.map(item => item.href))]);
      }
    });
  }
});
