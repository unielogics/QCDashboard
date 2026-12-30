import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CustomerAccess, type LoanCustomerAccess } from "../CustomerAccess";

const state = vi.hoisted(() => ({
  operator: { id: "staff", role: "super_admin", account_status: "active" },
  data: undefined as LoanCustomerAccess | undefined,
  error: null as Error | null,
  query: vi.fn(), api: vi.fn(),
}));
vi.mock("@/hooks/useApi", () => ({
  useCurrentUser: () => ({ data: state.operator, authScope: "synthetic-staff-session" }),
  useAuthedApi: () => state.api,
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => {
  state.query(options); return { data: state.data, error: state.error, isFetching: false, refetch: vi.fn() };
} }));
vi.mock("@/components/settings/ClientAccessDrawer", () => ({ ClientAccessDrawer: () => null }));

const render = (userId = "staff") => renderToStaticMarkup(createElement(CustomerAccess, { id: "facility", userId }));
const customer = () => ({
  subject: { subject_kind: "client", subject_id: "client", user_id: "customer", client_name: "Synthetic Customer",
    email: "fixture@example.test", login_state: "active", account_status: "active", account_types: ["funding"] },
  product_enabled: false, facility_enabled: false, can_open_loan: false,
} as LoanCustomerAccess["customers"][number]);

beforeEach(() => {
  state.operator = { id: "staff", role: "super_admin", account_status: "active" };
  state.data = { facility_id: "facility", loan_status: "closed", loan_portal_enabled: true, customers: [customer()], guidance: null };
  state.error = null; state.query.mockClear(); state.api.mockClear();
});

describe("servicing customer access card", () => {
  it("hides for other roles, suspended operators and a stale signed-in identity", () => {
    for (const role of ["loan_exec", "client", "dealer"]) {
      state.operator.role = role;
      expect(render()).toBe("");
      expect(state.query.mock.lastCall?.[0].enabled).toBe(false);
    }
    state.operator.role = "super_admin"; state.operator.account_status = "suspended";
    expect(render()).toBe("");
    state.operator.account_status = "active";
    expect(render("previous-staff")).toBe("");
  });
  it("uses the settings invalidation prefix and exact facility endpoint without mutation", async () => {
    const html = render();
    expect(html).toContain("Synthetic Customer"); expect(html).toContain("Enable this loan");
    expect(html).toContain("Active login"); expect(html).toContain("Not assigned");
    const options = state.query.mock.lastCall?.[0];
    expect(options.queryKey).toEqual(["client-access", "loan", "synthetic-staff-session", "staff", "facility"]);
    await options.queryFn();
    expect(state.api).toHaveBeenCalledExactlyOnceWith("/admin/client-access/loans/facility");
  });
  it("explains service-disabled grants and suspended accounts without offering automatic restoration", () => {
    state.data!.loan_portal_enabled = false;
    state.data!.customers[0].subject.account_status = "suspended";
    const html = render();
    expect(html).toContain("Customer portal service is disabled");
    expect(html).toContain("Manage access"); expect(html).toContain("account is suspended");
    expect(html).not.toContain("Enable this loan"); expect(html).not.toContain("Disable this loan");
  });
  it("shows explicit next steps for missing owners and failed lookup instead of guessing", () => {
    state.data!.customers = []; state.data!.guidance = "No eligible customer account is explicitly linked.";
    expect(render()).toContain("/settings?section=client_access");
    expect(render()).not.toContain("Invite with loan access");
    state.error = new Error("offline");
    expect(render()).toContain("Couldn’t verify customer access");
    expect(render()).not.toContain("Manage access</button>");
  });
  it("offers the existing invitation flow for an exact unclaimed source and resend guidance for pending logins", () => {
    state.data!.customers[0].subject.user_id = null;
    state.data!.customers[0].subject.login_state = "no_login";
    expect(render()).toContain("Invite with loan access");
    state.data!.customers[0].subject.user_id = "customer";
    state.data!.customers[0].subject.login_state = "invited";
    expect(render()).toContain("existing resend invitation action");
    expect(state.api).not.toHaveBeenCalled();
  });
});
