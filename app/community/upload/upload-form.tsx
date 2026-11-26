"use client";

import { useActionState } from "react";
import { uploadModel, type UploadState } from "./actions";

const initialState: UploadState = { status: "idle" };

export function UploadForm() {
  const [state, action, pending] = useActionState(uploadModel, initialState);

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm text-[var(--ink)]">
        Ticker
        <input
          name="ticker"
          required
          placeholder="e.g. AAPL"
          className="mono rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 uppercase text-[var(--ink)] placeholder:normal-case placeholder:text-[var(--muted)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[var(--ink)]">
        Target price
        <input
          name="target_price"
          type="number"
          step="0.01"
          min="0"
          required
          className="mono rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-[var(--ink)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[var(--ink)]">
        Time horizon
        <select
          name="horizon_months"
          defaultValue="12"
          className="rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-[var(--ink)]"
        >
          <option value="1">1 months</option>
          <option value="3">3 months</option>
          <option value="6">6 months</option>
          <option value="12">12 months</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-[var(--ink)]">
        Notes (optional)
        <textarea
          name="notes"
          rows={3}
          className="rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-[var(--ink)]"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm text-[var(--ink)]">
        Excel model (.xlsx / .xls)
        <input
          name="file"
          type="file"
          accept=".xlsx,.xls"
          required
          className="rounded border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-[var(--ink)]"
        />
      </label>
      {state.status === "error" && (
        <p className="text-sm text-[var(--down)]">{state.message}</p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--background)] disabled:opacity-50"
      >
        {pending ? "Uploading…" : "Upload"}
      </button>
    </form>
  );
}
