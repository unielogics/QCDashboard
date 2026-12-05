"use client";
import { PartnerTeamView } from "@/components/broker/workspace/PartnerTeamView";
import Link from "next/link";
import { isReferralPartner } from "@/lib/roleAccess";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { useCurrentUser } from "@/hooks/useApi";
export default function PartnerTeamPage() { const viewer = useCurrentUser(); if (viewer.data && !isReferralPartner(viewer.data.role)) return <p>This firm workspace is for referral partners. <Link href="/pipeline">Open your existing pipeline</Link></p>; return <PartnerTeamView key={partnerViewerKey(viewer)} />; }
