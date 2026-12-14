import Link from "next/link";
import { AgreementMasthead } from "@/components/agreements/AgreementMasthead";
import { OWNER_REFERRAL_AGREEMENT_URL, PARTNER_ONBOARDING_URL } from "@/lib/referralAgreement";
import portal from "@/components/broker/workspace/PartnerPortal.module.css";
import styles from "@/components/agreements/AgreementPortal.module.css";

const agreements = [
  {
    slug: "mutual-nda-non-circumvention",
    title: "Mutual Nondisclosure & Non-Circumvention Agreement",
    description: "For counterparties protecting confidential information, introductions, and disclosed pre-existing relationships.",
  },
  {
    slug: "referral-protection",
    title: "Strategic Referral, Capital Advisory and Business Relationship Protection Agreement",
    description: "For referral partner companies establishing or renewing a formal referral relationship with Qualified Commercial.",
  },
];

export default function AgreementPortalPage() {
  return (
    <div className={portal.theme + " " + styles.page}>
      <AgreementMasthead />
      <main className={portal.container + " " + portal.content}>
        <div className={styles.heading}>
          <span className={portal.kicker}>Agreements</span>
          <h1>Fill and sign an agreement</h1>
          <p>Select an agreement below to fill in the required fields and sign electronically.</p>
        </div>
        <div className={styles.options}>
          {agreements.map(agreement => (
            <Link key={agreement.slug} href={`/agreement/${agreement.slug}`} className={styles.card}>
              <h2>{agreement.title}</h2>
              <p>{agreement.description}</p>
              <span className={styles.cardAction}>Fill and sign <span aria-hidden="true">→</span></span>
            </Link>
          ))}
        </div>
        <section className={styles.ownerEntry} aria-labelledby="firm-owner-title">
          <div>
            <h2 id="firm-owner-title">Invited partner firms</h2>
            <p>Sign in with the email from your invitation to complete your agreement steps.</p>
          </div>
          <div className={styles.setupActions}>
            <a className={portal.primary} href={PARTNER_ONBOARDING_URL}>Open agreement setup</a>
            <a className={styles.cardAction} href={OWNER_REFERRAL_AGREEMENT_URL}>Open firm owner agreement</a>
          </div>
        </section>
      </main>
    </div>
  );
}
