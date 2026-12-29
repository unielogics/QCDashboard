// Navigation, as data.
//
// The sidebar used to hold six flat arrays, one per role, and the operator's ran
// to twenty items. Twenty things in one undifferentiated list is not a menu, it
// is a haystack — so the daily-use items are grouped and the occasional ones move
// behind "All tools".
//
// **Relocation is not removal.** Every item that used to be in a sidebar is
// still reachable; the ones that left the sidebar are in `tools`. If you remove
// something from here, remove its route too, or it becomes a page nobody can
// find and nobody knows to delete.
//
// Badge COUNTS are deliberately absent. Items carry a `BadgeKey` and
// useNavBadges() resolves it at runtime, so this file stays static and
// serializable — you can read the whole IA without running the app.

import { Role } from "@/lib/enums.generated";

export type BadgeKey =
  | "myPipeline"
  | "dealerUnread"
  | "adminDealerUnread"
  | "vendorBuckets"
  | "myLeads";

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  badge?: BadgeKey;
  /** "/" must match exactly or it lights up on every route. */
  match?: "exact" | "prefix";
  /** Runtime gate. Replaces the old imperative splice of the Gmail inbox item. */
  requires?: "gmail";
}

export interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

export interface ToolItem {
  badge?: BadgeKey;
  label: string;
  icon: string;
  href: string;
  desc?: string;
}

export interface ToolGroup {
  id: string;
  label: string;
  items: ToolItem[];
}

export interface RoleNav {
  /** Sub-line under the wordmark: names which console you are in. */
  shellLabel: string;
  roleLabel: string;
  groups: NavGroup[];
  /** Empty hides the "All tools" button entirely. */
  tools: ToolGroup[];
  /** Renders the "Scoped account" card for thin, allow-listed roles. */
  scopeNote?: string;
}

const COMMS: NavGroup = {
  id: "comms",
  label: "Communication",
  items: [
    { label: "Messages", href: "/messages", icon: "chat" },
    { label: "Inbox", href: "/inbox", icon: "mail", requires: "gmail" },
    { label: "Calendar", href: "/calendar", icon: "cal" },
  ],
};

const OPERATOR_REPORTING: NavGroup = {
  id: "reporting",
  label: "Reporting",
  items: [
    { label: "Reports", href: "/reports", icon: "reports" },
    { label: "Ads", href: "/admin/ads", icon: "flag" },
  ],
};

const ANALYSIS_TOOLS: ToolGroup = {
  id: "analysis",
  label: "Analysis",
  items: [
    { label: "Deal analyzer", href: "/deal-analyzer/fix-and-flip?new=1", icon: "hammer", desc: "Model a fix & flip or rental" },
    { label: "Simulator", href: "/simulator", icon: "calc", desc: "Rate, DSCR and payment scenarios" },
    { label: "Rate sheet", href: "/rates", icon: "sliders", desc: "Current pricing by program" },
    { label: "Reports", href: "/reports", icon: "trend", desc: "Funded, pipeline and pull-through" },
  ],
};

export const NAV_BY_ROLE: Record<string, RoleNav> = {
  // ── Super admin ────────────────────────────────────────────────────────
  [Role.SUPER_ADMIN]: {
    shellLabel: "Operator console",
    roleLabel: "Super admin",
    groups: [
      {
        id: "desk",
        label: "Working desk",
        items: [
          { label: "Dashboard", href: "/", icon: "home", match: "exact" },
          { label: "Pipeline", href: "/pipeline", icon: "layers" },
          { label: "Clients", href: "/clients", icon: "clients" },
          { label: "Loans", href: "/loans", icon: "vault" },
          { label: "Payments", href: "/payments", icon: "dollar" },
        ],
      },
      {
        id: "intake",
        label: "Files and documents",
        items: [
          { label: "Files", href: "/admin/ai-underwriter-leads", icon: "spark" },
          { label: "Documents", href: "/admin/buckets", icon: "lock" },
          { label: "Foreclosure rescues", href: "/foreclosure-rescues", icon: "bolt" },
          { label: "Prequalifications", href: "/admin/prequal-requests", icon: "docCheck" },
          { label: "Partner operations", href: "/admin/partner-compensation", icon: "clients" },
        ],
      },
      OPERATOR_REPORTING,
      {
        // The Rule 506(b) loan-participation program: publish a funded file
        // as a listing, review members, keep the Form D clock. Super admin
        // only; the middleware and each page enforce it.
        id: "marketplace",
        label: "Marketplace",
        items: [
          { label: "Listings", href: "/admin/marketplace", icon: "layers", match: "exact" },
          { label: "Members", href: "/admin/marketplace/members", icon: "clients" },
          { label: "Compliance", href: "/admin/marketplace/compliance", icon: "shieldChk" },
          { label: "Transfers", href: "/admin/marketplace/transfers", icon: "trend" },
        ],
      },
      {
        ...COMMS,
        items: [...COMMS.items, { label: "Email marketing", href: "/admin/email-marketing", icon: "mail" }],
      },
    ],
    tools: [
      {
        id: "underwriting",
        label: "Underwriting",
        items: [
          { label: "Lenders", href: "/admin/lenders", icon: "building", desc: "Directory and appetite" },
          { label: "Vault", href: "/vault", icon: "vault", desc: "Loan documents by file" },
        ],
      },
      ANALYSIS_TOOLS,
      {
        id: "admin",
        label: "Administration",
        items: [
          { label: "Settings", href: "/settings", icon: "gear", desc: "Firm-wide configuration" },
          { label: "People & access", href: "/settings?section=access", icon: "clients", desc: "Client permissions, team roles, invitations and account controls" },
          { label: "Agreements", href: "/admin/agreements", icon: "docCheck", desc: "Contract templates and status" },
          { label: "Communications", href: "/admin/communications", icon: "mail", desc: "Every message sent, and what caused it" },
          { label: "Dealer messages", href: "/admin/dealer-messages", icon: "chat", desc: "Partner channel", },
          { label: "Rewards", href: "/rewards", icon: "trophy", desc: "Referral incentives" },
          { label: "Booking page", href: "/settings?section=booking", icon: "link", desc: "Your public scheduling link" },
        ],
      },
    ],
  },

  // ── Underwriter (loan exec) ────────────────────────────────────────────
  [Role.LOAN_EXEC]: {
    shellLabel: "Operator console",
    roleLabel: "Underwriter",
    groups: [
      {
        id: "desk",
        label: "Working desk",
        items: [
          { label: "Dashboard", href: "/", icon: "home", match: "exact" },
          { label: "Pipeline", href: "/pipeline", icon: "layers" },
          { label: "Clients", href: "/clients", icon: "clients" },
          { label: "Loans", href: "/loans", icon: "vault" },
          { label: "Payments", href: "/payments", icon: "dollar" },
        ],
      },
      {
        id: "uw",
        label: "Files",
        items: [
          { label: "Files", href: "/admin/ai-underwriter-leads", icon: "spark" },
          { label: "Foreclosure rescues", href: "/foreclosure-rescues", icon: "bolt" },
          { label: "Prequalifications", href: "/admin/prequal-requests", icon: "docCheck" },
          { label: "Partner operations", href: "/admin/partner-compensation", icon: "clients" },
        ],
      },
      OPERATOR_REPORTING,
      COMMS,
    ],
    tools: [
      {
        id: "uw-tools",
        label: "Underwriting",
        items: [
          { label: "Vault", href: "/vault", icon: "vault", desc: "Loan documents by file" },
        ],
      },
      ANALYSIS_TOOLS,
      {
        id: "admin",
        label: "Administration",
        items: [
          { label: "Communications", href: "/admin/communications", icon: "mail", desc: "Every message sent, and what caused it" },
          { label: "Booking page", href: "/booking-settings", icon: "link" },
        ],
      },
    ],
  },

  // ── Agent (broker) ─────────────────────────────────────────────────────
  [Role.BROKER]: {
    shellLabel: "Real Estate Funding",
    roleLabel: "Real Estate Originator",
    groups: [
      {
        id: "desk",
        label: "My desk",
        items: [
          { label: "Dashboard", href: "/", icon: "home", match: "exact" },
          { label: "My pipeline", href: "/pipeline", icon: "layers", badge: "myPipeline" },
          { label: "Referral files", href: "/broker/ai-underwriter-leads", icon: "spark" },
          { label: "Active programs", href: "/broker/programs", icon: "docCheck" },
          { label: "Clients", href: "/clients", icon: "clients" },
        ],
      },
      {
        id: "comms",
        label: "Communication",
        items: [
          { label: "Messages", href: "/messages", icon: "chat" },
          { label: "Inbox", href: "/inbox", icon: "mail", requires: "gmail" },
          { label: "Calendar", href: "/calendar", icon: "cal" },
          { label: "Booking page", href: "/booking-settings", icon: "link" },
        ],
      },
    ],
    tools: [
      {
        id: "automation",
        label: "Automation",
        items: [
          { label: "AI outreach", href: "/ai-agents", icon: "spark", desc: "Cadences and sequences" },
        ],
      },
      ANALYSIS_TOOLS,
      {
        id: "admin",
        label: "Administration",
        items: [{ label: "Settings", href: "/agent-settings", icon: "gear" }],
      },
    ],
  },

  // ── Regional manager ───────────────────────────────────────────────────
  // Kept deliberately: this role is live in the Role enum and owns
  // /regional-agents. The design canvas does not show it, which is a gap in the
  // design rather than a decision to retire the role.
  [Role.REGIONAL_MANAGER]: {
    shellLabel: "Regional console",
    roleLabel: "Regional manager",
    groups: [
      {
        id: "desk",
        label: "Team desk",
        items: [
          { label: "Dashboard", href: "/", icon: "home", match: "exact" },
          { label: "Portfolio pipeline", href: "/pipeline", icon: "layers" },
          { label: "Agents", href: "/regional-agents", icon: "clients" },
          { label: "Clients", href: "/clients", icon: "clients" },
        ],
      },
      {
        id: "comms",
        label: "Communication",
        items: [
          { label: "Messages", href: "/messages", icon: "chat" },
          { label: "Inbox", href: "/inbox", icon: "mail", requires: "gmail" },
          { label: "Calendar", href: "/calendar", icon: "cal" },
          { label: "Booking page", href: "/booking-settings", icon: "link" },
        ],
      },
    ],
    tools: [
      {
        id: "analysis",
        label: "Analysis",
        items: [{ label: "Reports", href: "/reports", icon: "trend", desc: "Team performance" }],
      },
    ],
  },

  // ── Client (borrower) ──────────────────────────────────────────────────
  [Role.CLIENT]: {
    shellLabel: "Borrower view",
    roleLabel: "Client",
    groups: [
      {
        id: "mine",
        label: "My account",
        items: [
          { label: "Dashboard", href: "/", icon: "home", match: "exact" },
          { label: "My file", href: "/pipeline", icon: "layers" },
          { label: "Capital Readiness", href: "/client/dealer-intakes", icon: "docCheck" },
          { label: "Vault", href: "/vault", icon: "vault" },
        ],
      },
      {
        id: "comms",
        label: "Communication",
        items: [
          { label: "Messages", href: "/messages", icon: "chat" },
          { label: "Calendar", href: "/calendar", icon: "cal" },
          { label: "Profile", href: "/profile", icon: "user" },
        ],
      },
    ],
    tools: [],
    scopeNote: "You can see your own file and documents. Ask your advisor for anything else.",
  },

  // ── Vendor ─────────────────────────────────────────────────────────────
  [Role.VENDOR]: {
    shellLabel: "Vendor file rooms",
    roleLabel: "Vendor",
    groups: [
      {
        id: "vendor",
        label: "Vendor access",
        items: [
          { label: "Documents", href: "/vendor/buckets", icon: "lock", badge: "vendorBuckets" },
          { label: "Profile", href: "/profile", icon: "user" },
        ],
      },
    ],
    tools: [],
    scopeNote: "You can see only the document rooms assigned to you.",
  },

  // Partner daily work stays in one compact workspace; occasional tools
  // remain available in its right-side Actions menu.
  [Role.DEALER_PARTNER]: {
    shellLabel: "Partner workspace",
    roleLabel: "Referral Partner",
    groups: [{ id: "referrals", label: "Workspace", items: [
      { label: "Partner workspace", href: "/broker/ai-underwriter-leads", icon: "clients", badge: "myLeads" },
    ] }],
    tools: [],
    scopeNote: "Assigned and shared client files. Firm administrators can manage their firm's team and file assignments.",
  },
  [Role.PROFESSIONAL_REFERRAL_PARTNER]: {
    shellLabel: "Partner workspace",
    roleLabel: "Referral Partner",
    groups: [{ id: "referrals", label: "Workspace", items: [
      { label: "Partner workspace", href: "/broker/ai-underwriter-leads", icon: "clients", badge: "myLeads" },
    ] }],
    tools: [],
    scopeNote: "Assigned and shared client files. Firm administrators can manage their firm's team and file assignments.",
  },

  [Role.FIELD_REP]: {
    shellLabel: "Field desk",
    roleLabel: "Field representative",
    groups: [
      {
        id: "desk",
        label: "My desk",
        items: [
          { label: "Dashboard", href: "/", icon: "home", match: "exact" },
          { label: "Calendar", href: "/calendar", icon: "cal" },
          { label: "Messages", href: "/messages", icon: "chat" },
          { label: "Profile", href: "/profile", icon: "user" },
        ],
      },
    ],
    tools: [],
    scopeNote: "You can manage only appointments and files assigned to you.",
  },
};

/**
 * Roles with no entry of their own.
 *
 * LENDER and FIELD_REP previously fell through to the twenty-item operator nav
 * by accident — an omission, not a decision, and one that showed them admin
 * routes they cannot use. They get an explicit minimal shell instead.
 */
const MINIMAL: RoleNav = {
  shellLabel: "Console",
  roleLabel: "Member",
  groups: [
    {
      id: "desk",
      label: "Desk",
      items: [
        { label: "Dashboard", href: "/", icon: "home", match: "exact" },
        { label: "Messages", href: "/messages", icon: "chat" },
        { label: "Profile", href: "/profile", icon: "user" },
      ],
    },
  ],
  tools: [],
  scopeNote: "Limited access. Ask an administrator if you need more.",
};

export function navForRole(role: string | undefined | null): RoleNav {
  if (!role) return NAV_BY_ROLE[Role.CLIENT];
  return NAV_BY_ROLE[role] ?? MINIMAL;
}

export function navForUser(user: import("@/lib/types").User | undefined): RoleNav {
  const nav = navForRole(user?.role);
  if (!user || (user.role !== Role.CLIENT && user.role !== Role.DEALER)) return nav;
  const loans = user.account_status === "active" && user.can_access_loans === true && user.loan_portal_enabled === true;
  if (!loans) return nav;
  const item: NavItem = { label: "Loans", href: "/loan-portal", icon: "layers" };
  if (!user.can_access_funding) return {
    shellLabel: "Customer portal", roleLabel: "Client", tools: [],
    groups: [{ id: "servicing", label: "My account", items: [item, { label: "Messages", href: "/messages", icon: "chat" }] }],
    scopeNote: "Your assigned loans, payment schedule and loan support.",
  };
  return { ...nav, groups: nav.groups.map((group, index) => index ? group : { ...group, items: [...group.items, item] }) };
}

/** True when `href` should render as the active nav item for `pathname`. */
export function isActive(item: NavItem, pathname: string): boolean {
  if (item.match === "exact" || item.href === "/") return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}
