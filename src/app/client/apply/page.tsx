"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/design-system/Icon";
import { BusinessProfileFields } from "@/components/intake/BusinessProfileFields";
import { NO_SMS_CHOICES, OnboardingConsent, smsChoicesBody } from "@/components/intake/OnboardingConsent";
import { RoomPinFields } from "@/components/room/RoomPinFields";
import { useAuthedApi, useCurrentUser } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { optionalBusinessAmount } from "@/lib/businessFundingIntake";
import { emptyBusinessProfile, newBusinessProfileBody, newBusinessProfileProblem, type Lang } from "@/lib/businessProfile";
import { APPLICATIONS_PATH, clientWorkspaces } from "@/lib/clientWorkspaces";
import { Role } from "@/lib/enums.generated";
import { validPhone } from "@/lib/formCoerce";
import { LENDING_INTENTS, MAIN_STREET_INTENTS, type MainStreetIntent } from "@/lib/intakeIndustries";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";
import { RE_TRANSACTION_TYPES } from "@/lib/realEstateVocabulary";
import { chosenRoomPinProblem } from "@/lib/roomPin";
import { cleanPropertyAddress, PROPERTY_ADDRESS_MAX } from "@/lib/subjectProperty";
import type { User } from "@/lib/types";
import styles from "./page.module.css";

const variants = [
  { value: "main_street", icon: "building", en: "Main Street business", es: "Negocio Main Street" },
  { value: "dealer", icon: "key", en: "Auto dealership", es: "Concesionario de autos" },
  { value: "real_estate", icon: "home", en: "Real estate", es: "Bienes raíces" },
] as const;
type Variant = typeof variants[number]["value"];

const intentEs: Record<MainStreetIntent, string> = {
  working_capital: "Capital de trabajo o préstamo comercial",
  merchant_cash_advance: "Adelanto de efectivo para comerciantes",
  equipment: "Financiamiento de equipo o vehículo",
  refinance_debt: "Refinanciar deudas o adelantos",
  merchant_services: "Reducir las tarifas de procesamiento de tarjetas",
  business_systems: "Punto de venta o sistemas comerciales",
  not_sure: "Necesito orientación",
};
const transactionEs: Record<typeof RE_TRANSACTION_TYPES[number], string> = {
  Purchase: "Compra", Refinance: "Refinanciamiento", "Cash-out refinance": "Refinanciamiento con retiro de efectivo",
  "Home equity (HELOC)": "Línea de crédito hipotecaria (HELOC)", Bridge: "Préstamo puente",
  Construction: "Construcción", "Portfolio review": "Revisión de cartera", "Not sure yet": "Aún no lo sé",
};

const applicationUrl = (id: string) => APPLICATIONS_PATH + "?intake=" + encodeURIComponent(id);

export default function ClientApplyPage() {
  const { data: user, authScope, isError } = useCurrentUser();
  if (!user || !authScope) return <p role="status">{isError ? "Unable to verify your account." : "Checking your account…"}</p>;
  if (user.role !== Role.CLIENT || !clientWorkspaces(user)?.funding) {
    return <p role="alert">{user.ui_locale === "es" ? "Necesita una cuenta de cliente con acceso a financiamiento." : "You need a client account with funding access to apply."}</p>;
  }
  // A session change discards every answer, the PIN, consent and any pending request.
  return <ApplicationForm key={authScope + ":" + user.id} user={user} />;
}

function ApplicationForm({ user }: { user: User }) {
  const api = useAuthedApi();
  const router = useRouter();
  const [locale, setLocale] = useState<Lang>(user.ui_locale ?? "en");
  const es = locale === "es";
  const [step, setStep] = useState(0);
  const [variant, setVariant] = useState<Variant>("main_street");
  const property = variant === "real_estate";
  const [name, setName] = useState(user.name ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [amount, setAmount] = useState("");
  const [business, setBusiness] = useState("");
  const [profile, setProfile] = useState(emptyBusinessProfile);
  const [intent, setIntent] = useState("");
  const [investor, setInvestor] = useState("");
  const [address, setAddress] = useState("");
  const [transaction, setTransaction] = useState("");
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [legal, setLegal] = useState(false);
  const [sms, setSms] = useState(NO_SMS_CHOICES);
  const [existingId, setExistingId] = useState("");
  const [separate, setSeparate] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const attempt = useRef("");
  const heading = useRef<HTMLHeadingElement>(null);
  const requested = optionalBusinessAmount(amount);
  const steps = es ? ["Solicitud", "Detalles", "Revisión"] : ["Request", "Details", "Review"];
  const typeLabel = variants.find(item => item.value === variant)![locale];
  const purpose = MAIN_STREET_INTENTS.find(item => item.slug === intent);
  const intentLabel = (item: typeof MAIN_STREET_INTENTS[number]) => es ? intentEs[item.slug] : item.slug === "not_sure" ? "I need help choosing" : item.label;
  const transactionLabel = (item: typeof RE_TRANSACTION_TYPES[number]) => es ? transactionEs[item] : item;
  const canCreate = legal && sms.email && sms.transactional && !chosenRoomPinProblem(pin, confirmation, locale) && (!existingId || separate);

  useEffect(() => () => request.current?.abort(), []);

  function resetAttempt() {
    attempt.current = "";
    setExistingId("");
    setSeparate(false);
    setError("");
  }

  function go(next: number) {
    setError("");
    setStep(next);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start" });
    });
  }

  function problem() {
    if (step === 0) {
      if (!name.trim()) return es ? "Escriba su nombre completo." : "Enter your full name.";
      if (!validPhone(phone)) return es ? "Revise su número de teléfono." : "Enter a valid phone number, including the country code for international numbers.";
      if (!/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount.trim()) || !requested) {
        return es ? "Ingrese un monto en dólares mayor que cero y de hasta $100,000,000." : "Enter a dollar amount greater than zero and up to $100,000,000.";
      }
    } else if (step === 1) {
      if (property) {
        if (!investor.trim() || !cleanPropertyAddress(address) || !transaction) return es ? "Complete los datos de la propiedad y del inversionista." : "Complete the property and investor details.";
      } else {
        if (!business.trim()) return es ? "Escriba el nombre legal del negocio." : "Enter your legal business name.";
        if (!validPhone(profile.business_phone)) return es ? "Revise el teléfono del negocio." : "Enter a valid business phone number.";
        if (!/^\d+$/.test(profile.employee_count ?? "")) return es ? "Ingrese el número de empleados." : "Enter a whole number of employees.";
        return newBusinessProfileProblem(profile, locale);
      }
    }
    return null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (request.current) return;
    const message = problem();
    if (message) { setError(message); return; }
    if (step < 2) { go(step + 1); return; }
    if (!canCreate) return;

    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      // Identical retries, including an explicit separate-file confirmation, reuse this key.
      attempt.current ||= crypto.randomUUID();
      const result = await api<{ intake_id: string; created: boolean }>("/buckets/client/intakes/start", {
        method: "POST", signal: controller.signal,
        body: JSON.stringify({
          variant, idempotency_key: attempt.current, locale, full_name: name.trim(), phone: phone.trim(),
          requested_amount: requested, secure_room_pin: pin,
          ...(existingId && separate ? { confirmed_existing_intake_id: existingId } : {}),
          ...(property ? {
            investor_name: investor.trim(), target_property_address: cleanPropertyAddress(address), transaction_type: transaction,
          } : {
            business_name: business.trim(), ...newBusinessProfileBody(profile), employee_count: Number(profile.employee_count),
            ...(variant === "main_street" ? { intent } : {}),
          }),
          terms_accepted: legal, privacy_accepted: legal, terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION,
          ...smsChoicesBody(sms),
        }),
      });
      if (controller.signal.aborted) return;
      if (!result?.intake_id) throw new Error();
      router.replace(applicationUrl(result.intake_id));
    } catch (reason) {
      if (controller.signal.aborted) return;
      request.current = null;
      setBusy(false);
      const duplicate = reason instanceof ApiError && reason.status === 409
        ? (reason.body as { detail?: { intake_id?: unknown } } | null)?.detail?.intake_id : null;
      if (typeof duplicate === "string" && duplicate) {
        setExistingId(duplicate);
        setSeparate(false);
        return;
      }
      if (reason instanceof ApiError && reason.status === 409) {
        // The active file may have changed since confirmation. Never replay
        // permission to create a separate application against another file.
        setExistingId("");
        setSeparate(false);
      }
      setError(reason instanceof ApiError && reason.status < 500 ? reason.message :
        es ? "No pudimos confirmar la solicitud. Vuelva a intentarlo con los mismos datos." : "We couldn’t confirm your application. Retry with the same details.");
    }
  }

  return (
    <div className={styles.page} lang={locale}>
      <header className={styles.header}>
        <div>
          <Link href={APPLICATIONS_PATH}><Icon name="arrowL" size={14} /> {es ? "Mis solicitudes" : "My applications"}</Link>
          <h1>{es ? "Nueva solicitud" : "New application"}</h1>
        </div>
        <button type="button" className="btn" disabled={busy} onClick={() => { resetAttempt(); setLocale(es ? "en" : "es"); }}>{es ? "English" : "Español"}</button>
      </header>
      <ol className={styles.steps}>
        {steps.map((label, index) => <li key={index} aria-current={index === step ? "step" : undefined} data-done={index < step}>
          <span>{index < step ? <Icon name="check" size={14} /> : index + 1}</span>{label}
        </li>)}
      </ol>
      <form className={styles.card} onSubmit={submit} aria-busy={busy}>
        <h2 ref={heading} tabIndex={-1}>
          {step === 0 ? (es ? "¿Qué desea financiar?" : "What would you like to finance?") :
            step === 1 ? typeLabel : (es ? "Revise y autorice su solicitud" : "Review and authorize your application")}
        </h2>
        <fieldset disabled={busy} className={styles.fields} onChangeCapture={resetAttempt}>
          {step === 0 ? <>
            <fieldset className={styles.variants} aria-label={es ? "Tipo de solicitud" : "Application type"}>
              {variants.map(item => <label key={item.value}>
                <Icon name={item.icon} size={22} stroke={1.7} />
                <span>{item[locale]}</span>
                <input type="radio" name="application-type" value={item.value} checked={variant === item.value} onChange={() => setVariant(item.value)} />
              </label>)}
            </fieldset>
            <div className={styles.columns}>
              <label className={styles.field}>{es ? "Monto solicitado (USD)" : "Requested amount (USD)"}
                <input inputMode="decimal" required placeholder="50,000" maxLength={16} value={amount} onChange={e => setAmount(e.target.value)} />
              </label>
              {variant === "main_street" && <label className={styles.field}>{es ? "Uso de los fondos" : "Funding need"}
                <select required value={intent} onChange={e => setIntent(e.target.value)}>
                  <option value="">{es ? "Seleccione una opción" : "Choose a purpose"}</option>
                  {MAIN_STREET_INTENTS.filter(item => LENDING_INTENTS.has(item.slug)).map(item => <option key={item.slug} value={item.slug}>{intentLabel(item)}</option>)}
                </select>
              </label>}
            </div>
            <div className={styles.columns}>
              <label className={styles.field}>{es ? "Nombre completo" : "Full name"}
                <input required maxLength={180} autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
              </label>
              <label className={styles.field}>{es ? "Teléfono móvil" : "Mobile phone"}
                <input type="tel" required autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} />
              </label>
            </div>
            <p className={styles.note}>{es ? "Podrá revisar sus datos antes de crear el expediente. Sus otras solicitudes se conservarán." : "You’ll review your details before creating a file. Your existing applications will stay unchanged."}</p>
          </> : step === 1 ? property ? <>
            <div className={styles.columns}>
              <label className={styles.field}>{es ? "Nombre del inversionista" : "Investor name"}
                <input required maxLength={180} value={investor} onChange={e => setInvestor(e.target.value)} />
              </label>
              <label className={styles.field}>{es ? "Tipo de transacción" : "Transaction type"}
                <select required value={transaction} onChange={e => setTransaction(e.target.value)}>
                  <option value="">{es ? "Seleccione la transacción" : "Choose a transaction"}</option>
                  {RE_TRANSACTION_TYPES.map(item => <option key={item} value={item}>{transactionLabel(item)}</option>)}
                </select>
              </label>
            </div>
            <label className={styles.field}>{es ? "Dirección de la propiedad" : "Property address"}
              <input required maxLength={PROPERTY_ADDRESS_MAX} placeholder={es ? "Calle, ciudad, estado y código postal" : "Street, city, state and ZIP"} value={address} onChange={e => setAddress(e.target.value)} />
            </label>
          </> : <>
            <label className={styles.field}>{es ? "Nombre legal del negocio" : "Legal business name"}
              <input required autoComplete="organization" maxLength={180} value={business} onChange={e => setBusiness(e.target.value)} />
            </label>
            <BusinessProfileFields language={locale} value={profile} onChange={patch => setProfile(current => ({ ...current, ...patch }))} />
          </> : <>
            <div className={styles.summary}>
              <strong>{property ? investor : business}</strong>
              <b>{requested?.toLocaleString("en-US", { style: "currency", currency: "USD" })}</b>
              <span>{[typeLabel, property ? transactionLabel(transaction as typeof RE_TRANSACTION_TYPES[number]) : variant === "main_street" && purpose ? intentLabel(purpose) : ""].filter(Boolean).join(" · ")}</span>
              <span>{property ? address : [profile.business_street, profile.business_city, profile.business_state, profile.business_zip].join(", ")}</span>
              <span>{name} · {phone}</span>
            </div>
            <RoomPinFields locale={locale} pin={pin} confirmation={confirmation} onPinChange={setPin} onConfirmationChange={setConfirmation} />
            <OnboardingConsent language={locale} legalAccepted={legal} onLegalChange={setLegal} sms={sms} onSmsChange={setSms}
              legalLabel={<>{es ? "Autorizo a Qualified Commercial a crear un expediente para esta solicitud. Acepto los " : "I authorize Qualified Commercial to create a file for this request. I agree to the "}
                <Link href="/terms" target="_blank" rel="noreferrer">{es ? "Términos" : "Terms"}</Link>
                {es ? " y la " : " and "}
                <Link href="/privacy" target="_blank" rel="noreferrer">{es ? "Política de privacidad" : "Privacy Policy"}</Link>.</>} />
          </>}
        </fieldset>
        {existingId && step === 2 && <div className={styles.duplicate}>
          <strong role="alert">{es ? "Ya tiene una solicitud activa de este tipo." : "You already have an active application of this type."}</strong>
          {!busy && <Link href={applicationUrl(existingId)}>{es ? "Abrir la solicitud existente" : "Open existing application"}</Link>}
          <label>
            <input type="checkbox" checked={separate} disabled={busy} onChange={e => setSeparate(e.target.checked)} />
            {es ? "Esta es una solicitud diferente. Quiero crear un expediente separado." : "This is a different request. I want to create a separate file."}
          </label>
        </div>}
        {error && <div role="alert" className={styles.error}>{error}</div>}
        <footer className={styles.actions}>
          {!busy && <Link href={APPLICATIONS_PATH}>{es ? "Cancelar" : "Cancel"}</Link>}
          {step > 0 && <button type="button" className="btn" disabled={busy} onClick={() => go(step - 1)}>{es ? "Atrás" : "Back"}</button>}
          <button type="submit" className="btn pri" disabled={busy || (step === 2 && !canCreate)}>
            {busy ? (es ? "Creando…" : "Creating…") :
              step === 0 ? (es ? "Continuar" : "Continue") :
              step === 1 ? (es ? "Revisar solicitud" : "Review application") :
              existingId ? (es ? "Crear solicitud separada" : "Create separate application") :
              (es ? "Crear solicitud" : "Create application")}
            <Icon name={step === 2 ? "lock" : "arrowR"} />
          </button>
        </footer>
      </form>
    </div>
  );
}
