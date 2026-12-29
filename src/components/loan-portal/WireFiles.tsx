"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi } from "@/hooks/useApi";
import { portalError, portalPath, proofFormat, proofTypes } from "@/lib/loanPortal";
import styles from "./portal.module.css";

function useFileUrl(file?: Blob) {
  const [current, setCurrent] = useState<{ file: Blob; url: string }>();
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCurrent({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return current?.file === file ? current?.url : undefined;
}

function ImagePreview({ url, large = false }: { url: string; large?: boolean }) {
  // Private, short-lived blob URLs must stay in this browser.
  return <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open full transfer image">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className={large ? styles.proofImage : styles.thumb} alt="Transfer confirmation" src={url} />
  </a>;
}

export function WireProof({ file, onChange, disabled, pdfOnly = false }: {
  file?: File;
  onChange: (file: File | undefined, invalid: boolean) => void;
  disabled: boolean;
  pdfOnly?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const revision = useRef(0);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const url = useFileUrl(file);
  const label = pdfOnly ? "Staff PDF" : "Proof of transfer";
  function clear() {
    revision.current++;
    if (input.current) input.current.value = "";
    setChecking(false);
    setError("");
    onChange(undefined, false);
  }
  async function select(files: File[]) {
    if (disabled || !files.length) return;
    clear();
    const ticket = revision.current;
    onChange(undefined, true);
    setChecking(true);
    try {
      if (files.length !== 1) throw new Error("Choose just one file.");
      const file = files[0];
      const format = await proofFormat(file, pdfOnly);
      const typed = file.type ? file : new File([file], file.name, { type: format });
      if (format !== "application/pdf") {
        const blob = URL.createObjectURL(typed);
        try {
          const image = new Image();
          image.src = blob;
          await image.decode();
        } finally { URL.revokeObjectURL(blob); }
      }
      if (ticket === revision.current) onChange(typed, false);
    } catch (problem) {
      if (ticket === revision.current) {
        setError(problem instanceof Error && !(problem instanceof DOMException)
          ? problem.message : "We couldn’t read this file. Please choose a different copy.");
      }
    } finally {
      if (ticket === revision.current) setChecking(false);
    }
  }
  return <div className={styles.tight}>
    <input ref={input} hidden aria-label={label} type="file" aria-required={!pdfOnly} disabled={disabled}
      accept={pdfOnly ? "application/pdf,.pdf" : proofTypes}
      onChange={event => void select(Array.from(event.target.files ?? []))} />
    {file ? <div className={styles.selected}>
      {file.type.startsWith("image/") && url ? <ImagePreview url={url} /> : <Icon name="docCheck" size={24} />}
      <div className={styles.flex}><strong>{file.name}</strong>
        <small>{Math.max(1, Math.round(file.size / 1024)).toLocaleString()} KB
          {url && <> · <a href={url} target="_blank" rel="noopener noreferrer">Preview</a></>}
        </small>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.textButton} onClick={() => input.current?.click()} disabled={disabled}>Replace</button>
        <button type="button" className={styles.textButton} onClick={clear} disabled={disabled}>Remove</button>
      </div>
    </div> : <button type="button" className={styles.drop} disabled={disabled} data-active={drag}
      onClick={() => input.current?.click()}
      onDragOver={e => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); void select(Array.from(e.dataTransfer.files)); }}>
      <span className={styles.iconBox}><Icon name="upload" size={20} /></span>
      <span><strong>{checking ? "Checking file…" : pdfOnly ? "Choose a PDF" : "Choose PDF or image"}</strong>
        <span className={styles.dropHint}> or drop it here</span>
        <small>{pdfOnly ? "PDF" : "PDF, JPEG, PNG or WebP"} · up to 10 MB</small>
      </span>
    </button>}
    {error && <div role="alert" className={styles.error}>{error} {pdfOnly &&
      <button type="button" className={styles.textButton} onClick={clear} disabled={disabled}>Continue without PDF</button>}</div>}
  </div>;
}

export function PrivateFile({ path, filename, label, preview = false, disabled = false, onPreview }: {
  onPreview?: () => void;
  path: string; filename: string; label: string; preview?: boolean; disabled?: boolean;
}) {
  const api = useAuthedApi();
  const [file, setFile] = useState<Blob>();
  const url = useFileUrl(file);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function retrieve() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const endpoint = path.replace(/^\/api\/v1(?=\/)/, "");
      if (!endpoint.startsWith(portalPath + "/")) throw new Error();
      const blob = await api<Blob>(endpoint, { responseType: "blob" });
      if (!/^(application\/pdf|image\/(jpeg|webp|png))$/i.test(blob.type.split(";")[0])) throw new Error();
      if (preview) {
        setFile(blob);
        onPreview?.();
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      }
    } catch (e) {
      setError(portalError(e, "Could not open this file. Try again."));
    } finally { setBusy(false); }
  }
  return <div className={styles.tight}>
    <div className={styles.actions}>
      <button type="button" className={styles.secondary} disabled={disabled || busy}
        onClick={() => url ? setFile(undefined) : void retrieve()}>
        <Icon name={preview ? "eye" : "download"} />{busy ? "Opening…" : url ? "Hide preview" : label}
      </button>
      {url && <a href={url} download={filename}>Download original</a>}
    </div>
    {url && (file?.type.startsWith("image/") ? <ImagePreview large url={url} /> :
      <><a href={url} target="_blank" rel="noopener noreferrer">Open PDF in new tab</a>
        <iframe title={filename} className={styles.pdf} src={url} /></>)}
    {error && <span className={styles.error} role="alert">{error}</span>}
  </div>;
}
