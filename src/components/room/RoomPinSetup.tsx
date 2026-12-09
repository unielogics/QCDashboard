"use client";

import { useState } from "react";
import { apiBase } from "@/lib/api";
import { clientApiErrorDetail } from "@/lib/clientRoomDocuments";
import { chosenRoomPinProblem } from "@/lib/roomPin";
import { RoomPinFields } from "./RoomPinFields";

/** A generated invitation proves access, but setup must finish before the room opens. */
export function RoomPinSetup({ token, passcode, onSaved, locale = "en", experienceMode = "application" }: {
  token: string;
  passcode: string;
  onSaved: (pin: string) => void;
  locale?: "en" | "es";
  experienceMode?: "blueprint" | "application";
}) {
  const [pin, setPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const es = locale === "es";
  const ready = chosenRoomPinProblem(pin, confirmation, locale, passcode) === null;
  async function save() {
    const problem = chosenRoomPinProblem(pin, confirmation, locale, passcode);
    if (problem || busy) { if (problem) setError(problem); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch(`${apiBase}/api/v1/buckets/request/${encodeURIComponent(token)}/passcode`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode, new_passcode: pin }),
      });
      if (!response.ok) throw new Error(es ? "No se pudo guardar el PIN. Intente de nuevo." : clientApiErrorDetail(await response.json().catch(() => null), "That PIN could not be saved. Please try again.").message);
      onSaved(pin);
    } catch (caught) { setError(caught instanceof Error ? caught.message : es ? "No se pudo guardar el PIN. Intente de nuevo." : "That PIN could not be saved. Please try again."); }
    finally { setBusy(false); }
  }
  return <section className="application-room-section application-room-pin-gate is-required" aria-labelledby="room-pin-title">
    <div className="application-room-section-head"><div><span className="application-room-eyebrow">{es ? "Acceso seguro para volver" : "Secure return access"}</span><h2 id="room-pin-title">{es ? "Cree su PIN de 6 dígitos" : "Create your 6-digit PIN"}</h2><p>{experienceMode === "blueprint" ? es ? "Complete este paso para volver a su plan privado y continuar con sus cifras y documentos. Su expediente se conserva." : "Complete this step to return to your private blueprint and continue with your numbers and documents. Your existing file stays together." : "Complete this step before continuing to your application, forms and uploads. Your existing file stays together."}</p></div></div>
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <RoomPinFields pin={pin} confirmation={confirmation} onPinChange={setPin} onConfirmationChange={setConfirmation} disabled={busy} currentPin={passcode} locale={locale} />
      {error ? <div className="application-room-status bad" role="alert">{error}</div> : null}
      <button type="submit" className="application-room-primary" disabled={busy || !ready}>{busy ? es ? "Guardando…" : "Saving…" : es ? "Guardar PIN y abrir mi sala" : "Save PIN and open my room"}</button>
    </form>
  </section>;
}
