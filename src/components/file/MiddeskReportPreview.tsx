"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import { Icon } from "@/components/design-system/Icon";
import { Btn, IconBtn } from "@/components/ds";
import { Drawer } from "@/components/ds/Drawer";
import { saveBlobAs } from "@/lib/bucketFileSelection";
import { useAuthedApi } from "@/hooks/useApi";
import { destroyPdfResource } from "@/lib/pdfLifecycle";
import styles from "./MiddeskReportPreview.module.css";

type Props = { profileId: string; runId: string; production?: boolean; onClose: () => void };
type ReportState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; pdf: PDFDocumentProxy; file: Blob };

export function MiddeskReportPreview({ profileId, runId, production, onClose }: Props) {
  const api = useAuthedApi();
  const apiRef = useRef(api);
  apiRef.current = api;
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState<ReportState>({ status: "loading" });
  const path = "/application-profiles/" + encodeURIComponent(profileId) + "/middesk" + (production ? "/production" : "")
    + "/runs/" + encodeURIComponent(runId) + "/report.pdf";

  useEffect(() => {
    const controller = new AbortController();
    let loadingTask: PDFDocumentLoadingTask | null = null;

    function disposeDocument() {
      if (!loadingTask) return;
      const task = loadingTask;
      loadingTask = null;
      void destroyPdfResource(task);
    }

    async function openReport() {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      if (controller.signal.aborted) return;
      const file = await apiRef.current<Blob>(path, {
        responseType: "blob",
        headers: { Accept: "application/pdf" },
        signal: controller.signal,
      });
      const data = new Uint8Array(await file.arrayBuffer());
      if (controller.signal.aborted) return;
      if (new TextDecoder().decode(data.subarray(0, 5)) !== "%PDF-") throw new Error("Invalid PDF");

      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      loadingTask = pdfjs.getDocument({
        data,
        enableXfa: false,
        maxImageSize: 24_000_000,
        disableFontFace: true,
        useSystemFonts: false,
        verbosity: pdfjs.VerbosityLevel.ERRORS,
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        wasmUrl: "/pdfjs/wasm/",
        cMapUrl: "/pdfjs/cmaps/",
        cMapPacked: true,
        iccUrl: "/pdfjs/iccs/",
      });
      const pdf = await loadingTask.promise;
      if (!controller.signal.aborted) setReport({ status: "ready", pdf, file });
    }

    void openReport().catch(() => {
      disposeDocument();
      if (!controller.signal.aborted) setReport({ status: "failed" });
    });

    return () => {
      controller.abort();
      disposeDocument();
    };
  }, [attempt, path]);

  return (
    <Drawer open onClose={onClose} title="Middesk report" bodyClass={styles.body}
      headerActions={report.status === "ready" && (
        <IconBtn aria-label="Download PDF" title="Download PDF"
          onClick={() => saveBlobAs(report.file, `middesk-${production ? "" : "sandbox-"}report-${runId.replace(/[^a-zA-Z0-9-]/g, "_")}.pdf`)}>
          <Icon name="download" size={16} aria-hidden="true" />
        </IconBtn>
      )}>
      <div className={styles.content} aria-busy={report.status === "loading"}>
        {report.status === "loading" ? <p className="sub" role="status">Loading Middesk report…</p> : null}
        {report.status === "failed" ? (
          <div className={styles.recovery}>
            <p className="sub" role="alert">The Middesk report could not be opened.</p>
            <Btn size="sm" onClick={() => {
              setReport({ status: "loading" });
              setAttempt(current => current + 1);
            }}>Retry report</Btn>
          </div>
        ) : null}
        {report.status === "ready" ? <ReportPages pdf={report.pdf} /> : null}
      </div>
    </Drawer>
  );
}

function ReportPages({ pdf }: { pdf: PDFDocumentProxy }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const updateWidth = () => setWidth(element.clientWidth);
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    updateWidth();
    return () => observer.disconnect();
  }, []);

  return (
    <div className={styles.reader}>
      <nav className={styles.pageControls} aria-label="Middesk report pages">
        <IconBtn aria-label="Previous page" title="Previous page" disabled={pageNumber === 1}
          onClick={() => setPageNumber(current => Math.max(1, current - 1))}>
          <Icon name="chevL" size={16} aria-hidden="true" />
        </IconBtn>
        <span className="sub" aria-live="polite">Page {pageNumber} of {pdf.numPages}</span>
        <IconBtn aria-label="Next page" title="Next page" disabled={pageNumber === pdf.numPages}
          onClick={() => setPageNumber(current => Math.min(pdf.numPages, current + 1))}>
          <Icon name="chevR" size={16} aria-hidden="true" />
        </IconBtn>
      </nav>
      <div className={styles.viewport} ref={viewport}>
        {width > 0 ? <ReportPage key={pageNumber + ":" + width} pdf={pdf} pageNumber={pageNumber} width={width} /> : null}
      </div>
    </div>
  );
}

function ReportPage({ pdf, pageNumber, width }: { pdf: PDFDocumentProxy; pageNumber: number; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<"rendering" | "ready" | "failed">("rendering");
  const [text, setText] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let cancelled = false;
    let pdfPage: PDFPageProxy | null = null;
    let task: RenderTask | null = null;

    async function renderPage() {
      if (!target) return;
      const page = await pdf.getPage(pageNumber);
      if (cancelled) return;
      pdfPage = page;
      const original = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // Render one page at a time and cap the canvas allocation even for
      // unusual page sizes. CSS fits the rendered page to the available width.
      const scale = Math.min(width * dpr / original.width, Math.sqrt(6_000_000 / (original.width * original.height)), 4096 / Math.max(original.width, original.height));
      if (!Number.isFinite(scale) || scale <= 0) throw new Error("Invalid PDF page size");
      const viewport = page.getViewport({ scale });
      target.width = Math.max(1, Math.floor(viewport.width));
      target.height = Math.max(1, Math.floor(viewport.height));
      // A canvas paints page content without an interactive annotation or
      // scripting layer. It never navigates to embedded links or scripts.
      task = page.render({ canvas: target, viewport });
      await task.promise;
      if (cancelled) return;
      setStatus("ready");
      try {
        const content = await page.getTextContent();
        if (!cancelled) setText(content.items.flatMap(item => "str" in item ? [item.str] : []).join(" "));
      } catch {
        // An image-only or malformed text layer does not prevent viewing.
      }
    }

    void renderPage().catch(() => {
      if (!cancelled) setStatus("failed");
    });

    return () => {
      cancelled = true;
      task?.cancel();
      pdfPage?.cleanup();
      target.width = 0;
      target.height = 0;
    };
  }, [attempt, pageNumber, pdf, width]);

  return (
    <div className={styles.page} aria-busy={status === "rendering"}>
      {status === "rendering" ? <p className="sub" role="status">Rendering page {pageNumber}…</p> : null}
      {status === "failed" ? (
        <div className={styles.recovery}>
          <p className="sub" role="alert">This page could not be rendered.</p>
          <Btn size="sm" onClick={() => {
            setStatus("rendering");
            setAttempt(current => current + 1);
          }}>Retry page</Btn>
        </div>
      ) : null}
      <canvas ref={canvas} hidden={status !== "ready"} className={styles.canvas} role="img" aria-label={"Middesk report page " + pageNumber} />
      {status === "ready" && text ? <span className={styles.screenReaderText}>{text}</span> : null}
    </div>
  );
}
