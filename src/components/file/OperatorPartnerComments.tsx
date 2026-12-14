"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Btn, Field, Panel, Textarea, WarnLine } from "@/components/ds";
import { useAuthedApi } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import type { PartnerSubmittedFileNote } from "@/components/broker/workspace/PartnerSubmittedFileView";
import { formatDateTime } from "./leadFile";
import styles from "./OperatorPartnerComments.module.css";

type CommentHistory = { company_id: string; company_name: string; items: PartnerSubmittedFileNote[] };
type CommentDraft = { companyId: string; text: string; requestKey?: string };

const MAX_COMMENT_LENGTH = 4000;

export function OperatorPartnerComments({ intakeId, authScope }: { intakeId: string; authScope: string }) {
  const api = useAuthedApi();
  const queryClient = useQueryClient();
  const path = "/partner-workspace/files/" + encodeURIComponent(intakeId) + "/qc-comments";
  const queryKey = ["operator-partner-comments", authScope, intakeId] as const;
  const history = useQuery({
    queryKey,
    queryFn: ({ signal }) => api<CommentHistory>(path, { signal }),
    staleTime: 0,
    retry: false,
  });
  const audience = history.isError ? undefined : history.data;
  const [draft, setDraft] = useState<CommentDraft>();
  const [failure, setFailure] = useState("");
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const recipientId = useId();
  useEffect(() => () => operation.current?.abort(), []);

  const currentDraft = draft?.companyId === audience?.company_id ? draft : undefined;
  const text = currentDraft?.text ?? "";

  async function postComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!audience || !text.trim() || history.isFetching || operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    const requestKey = currentDraft?.requestKey ?? crypto.randomUUID();
    setDraft({ companyId: audience.company_id, text, requestKey });
    setFailure("");
    setPosted(false);
    setPosting(true);
    try {
      const comment = await api<PartnerSubmittedFileNote>(path, {
        method: "POST",
        body: JSON.stringify({
          body: text.trim(),
          expected_company_id: audience.company_id,
          idempotency_key: requestKey,
        }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      queryClient.setQueryData<CommentHistory>(queryKey, prior => {
        if (prior?.company_id !== audience.company_id) return prior;
        return { ...prior, items: [comment, ...prior.items.filter(item => item.id !== comment.id)] };
      });
      void queryClient.invalidateQueries({ queryKey });
      setDraft(undefined);
      setPosted(true);
    } catch (error) {
      if (controller.signal.aborted) return;
      setFailure(error instanceof Error ? error.message : "The comment could not be posted.");
      if (error instanceof ApiError && [404, 409].includes(error.status)) void history.refetch();
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setPosting(false);
    }
  }

  if (history.error instanceof ApiError && [403, 404].includes(history.error.status)) return null;

  return (
    <Panel title="Shared partner notes">
      <div className={styles.panel}>
        {history.isPending && <p role="status">Checking the partner audience…</p>}
        {history.isError && (
          <div className={styles.error}>
            <WarnLine>Partner comments could not be loaded.</WarnLine>
            <Btn onClick={() => void history.refetch()}>Retry</Btn>
          </div>
        )}
        {audience && <>
          <form className={styles.form} onSubmit={postComment}>
            <p id={recipientId}>
              Visible in <strong>{audience.company_name}</strong>’s portal to team members with access to this file.
            </p>
            <Field label={<label htmlFor={recipientId + "-comment"}>Comment to partner firm</label>}>
              <Textarea
                id={recipientId + "-comment"}
                rows={3}
                maxLength={MAX_COMMENT_LENGTH}
                aria-describedby={recipientId}
                value={text}
                disabled={posting}
                onChange={event => {
                  setDraft({ companyId: audience.company_id, text: event.target.value });
                  setFailure("");
                  setPosted(false);
                }}
              />
            </Field>
            {failure && <div role="alert"><WarnLine>{failure}</WarnLine></div>}
            {posted && <p role="status">Posted to the partner portal.</p>}
            <div className={styles.actions}>
              <Btn variant="pri" type="submit" disabled={!text.trim() || posting || history.isFetching}>
                {posting ? "Posting…" : "Post partner comment"}
              </Btn>
            </div>
          </form>
          {audience.items.length > 0 ? (
            <ol className={styles.history} aria-label="Partner channel note history">
              {audience.items.map(item => (
                <li key={item.id}>
                  <header>
                    <strong>{item.author_name || (item.author_kind === "partner" ? audience.company_name : "Qualified Commercial")}</strong>
                    <span>{item.author_kind === "partner" ? "Partner firm" : "QC"} · <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time></span>
                  </header>
                  <p>{item.body}</p>
                </li>
              ))}
            </ol>
          ) : <p className={styles.empty}>No notes in the Partner channel yet.</p>}
        </>}
      </div>
    </Panel>
  );
}
