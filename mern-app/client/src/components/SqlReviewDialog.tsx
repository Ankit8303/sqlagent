import { useEffect, useId, useRef, useState } from "react";
import type { InterruptPrompt } from "@/lib/types";

interface Props {
  interrupt: InterruptPrompt | null;
  onApprove: (query: string, reason: string) => void;
  onCancel: () => void;
}

function SqlReviewForm({
  initialQuery,
  purpose,
  onApprove,
  onCancel,
}: {
  initialQuery: string;
  purpose?: string;
  onApprove: (query: string, reason: string) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [reason, setReason] = useState("");

  return (
    <>
      <p className="text-xs text-muted mb-3">
        Approve the generated query as-is or edit it below before running against
        your data ({purpose ?? "final"}).
      </p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) {
            onApprove(query.trim(), reason.trim());
          }
        }}
        className="space-y-3"
      >
        <div>
          <label className="block text-xs text-muted mb-1">SQL Query</label>
          <textarea
            autoFocus
            rows={6}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-background border border-border font-mono text-xs text-zinc-200 focus:outline-none focus:border-accent"
            required
          />
        </div>

        <div>
          <label className="block text-xs text-muted mb-1">
            Reason for edit (optional)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Added LIMIT or filtered by active rows"
            className="w-full px-3 py-2 rounded-lg bg-background border border-border text-xs placeholder:text-zinc-600 focus:outline-none focus:border-accent"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg border border-border text-xs text-muted hover:text-foreground transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent/90 transition-colors"
          >
            Approve &amp; Run
          </button>
        </div>
      </form>
    </>
  );
}

export default function SqlReviewDialog({
  interrupt,
  onApprove,
  onCancel,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (interrupt && !dialog.open) {
      dialog.showModal();
    } else if (!interrupt && dialog.open) {
      dialog.close();
    }
  }, [interrupt]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-full max-w-xl rounded-xl border border-border bg-card text-foreground p-5 shadow-2xl"
    >
      <h1 id={titleId} className="text-base font-semibold mb-1">
        Review SQL Query Before Execution
      </h1>
      {interrupt && (
        <SqlReviewForm
          key={interrupt.query}
          initialQuery={interrupt.query}
          purpose={interrupt.purpose}
          onApprove={onApprove}
          onCancel={onCancel}
        />
      )}
    </dialog>
  );
}
