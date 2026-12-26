"use client";

import { useState } from "react";
import { Info, X } from "lucide-react";

export function DemoBanner() {
    const [dismissed, setDismissed] = useState(false);

    if (dismissed) {
        return null;
    }

    return (
        <div
            role="note"
            className="flex items-center justify-between gap-3 border-b border-[var(--rf-green)]/25 bg-[var(--rf-midnight)] px-4 py-2 text-xs text-white/90"
        >
            <div className="flex min-w-0 items-center gap-2">
                <Info size={14} className="shrink-0 text-[var(--rf-green)]" />
                <p className="truncate sm:whitespace-normal">
                    <strong className="font-semibold text-[var(--rf-green)]">Portfolio Demo:</strong>{" "}
                    Simulated payments &amp; test rides only — please do not enter real passwords, personal, or financial data.
                </p>
            </div>
            <button
                type="button"
                onClick={() => setDismissed(true)}
                aria-label="Dismiss demo notice"
                className="shrink-0 rounded-full p-1 text-white/70 transition hover:bg-white/10 hover:text-white"
            >
                <X size={14} />
            </button>
        </div>
    );
}
