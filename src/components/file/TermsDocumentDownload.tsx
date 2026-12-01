"use client";

import { useEffect, useRef, useState } from "react";
import { Btn } from "@/components/ds";
import { Icon } from "@/components/design-system/Icon";
import { useAuthedApi } from "@/hooks/useApi";
import { termsDocumentTitles, type TermsDocumentRecord } from "@/lib/termsDocuments";

export function TermsDocumentDownload({ document }: { document: TermsDocumentRecord }) {
  return <Download key={document.download_path} documentRecord={document} />;
}

function Download({ documentRecord: record }: { documentRecord: TermsDocumentRecord }) {
  const api = useAuthedApi();
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { pending.current?.abort(); }, []);

  async function download() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      const path = record.download_path.replace(/^\/api\/v1(?=\/)/, "");
      if (!path.startsWith("/") || path.startsWith("//")) throw new Error("The file link is unavailable.");
      const pdf = await api<Blob>(path, { responseType: "blob", headers: { Accept: "application/pdf" }, signal: controller.signal });
      if ((await pdf.slice(0, 5).text()) !== "%PDF-") throw new Error("The PDF could not be read. Try downloading again.");
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(pdf);
      try {
        const link = document.createElement("a");
        link.href = url;
        link.download = (record.filename || record.kind + "-v" + record.version + ".pdf").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_");
        document.body.appendChild(link);
        link.click();
        link.remove();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "The PDF could not be downloaded.");
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const title = termsDocumentTitles[record.kind];
  return <span className="terms-schedule-action"><Btn size="sm" disabled={busy} onClick={() => void download()}
    aria-label={`Download ${title}, version ${record.version}, PDF`}>
    <Icon name="download" size={14} aria-hidden="true" />{busy ? "Downloading…" : "Download PDF"}
  </Btn>{error && <small role="alert">{error}</small>}</span>;
}
