"use client";
import { PartnerEarningsView } from "@/components/broker/workspace/PartnerEarningsView";
import Link from "next/link";
import { isReferralPartner } from "@/lib/roleAccess";
import { partnerViewerKey } from "@/lib/partnerWorkspace";
import { useCurrentUser } from "@/hooks/useApi";
export default function PartnerEarningsPage() { const viewer = useCurrentUser(); if (viewer.data && !isReferralPartner(viewer.data.role)) return <p>This firm workspace is for referral partners. <Link href="/pipeline">Open your existing pipeline</Link></p>; return <PartnerEarningsView key={partnerViewerKey(viewer)} />; }
