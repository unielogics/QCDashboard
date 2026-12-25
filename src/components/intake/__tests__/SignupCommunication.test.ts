import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import SignUpPage from "@/app/sign-up/[[...sign-up]]/page";

const query = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: query }));
vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({ isLoaded: true, isSignedIn: false }),
  SignUp: () => "Account form",
}));
vi.mock("@/hooks/useRecordPendingSignupAttribution", () => ({ PENDING_SIGNUP_ATTRIBUTION_KEY: "fixture" }));

function render(search = "") {
  query.mockReturnValue(new URLSearchParams(search));
  const html = renderToStaticMarkup(createElement(SignUpPage));
  const labels = html.match(/<label\b[^>]*>.*?<\/label>/gs) ?? [];
  return { html, labels };
}

describe("account creation before an application", () => {
  it("keeps texts out of all checkboxes and explains the separate choices", () => {
    const { html, labels } = render();
    expect(labels).toHaveLength(2);
    expect(labels[0]).toContain("receive emails about my loan file");
    expect(labels[1]).toContain("Email me financing education");
    expect(labels.join(" ")).not.toMatch(/SMS|text messages|checked=/i);
    expect(html).toContain("Customer Care texts and marketing texts separately");
    expect(html).not.toContain("Account form");
  });

  it("continues to show only the documents for a partner invitation", () => {
    const { html, labels } = render("role=partner&__clerk_ticket=synthetic");
    expect(labels).toHaveLength(1);
    expect(labels[0]).toContain("Privacy Policy");
    expect(html).not.toMatch(/receive emails about my loan file|Email me financing education|Customer Care texts/);
  });
});
