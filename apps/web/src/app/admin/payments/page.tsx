"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
    AlertCircle,
    ArrowLeft,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    CreditCard,
    Loader2,
    RefreshCw,
    RotateCcw,
    Search,
    ShieldCheck,
    Wallet,
    X,
} from "lucide-react";

import {
    getAdminPayments,
    getAdminRefunds,
    retryAdminRefund,
    type AdminPayment,
    type AdminRefund,
    type PaymentStatus,
    type RefundStatus,
} from "@/lib/payments";
import type { PaymentMethod } from "@/lib/rides";
import { Button } from "@/components/ui/button";

const PAYMENT_STATUS_FILTERS: Array<"ALL" | PaymentStatus> = [
    "ALL",
    "PENDING",
    "PROCESSING",
    "SUCCEEDED",
    "FAILED",
    "CANCELLED",
];

const PAYMENT_METHOD_FILTERS: Array<"ALL" | PaymentMethod> = [
    "ALL",
    "UPI",
    "CARD",
    "CASH",
];

const REFUND_STATUS_FILTERS: Array<"ALL" | RefundStatus> = [
    "ALL",
    "PENDING",
    "PROCESSING",
    "SUCCEEDED",
    "FAILED",
];

const PAYMENT_BADGE: Record<PaymentStatus, string> = {
    PENDING: "bg-amber-50 text-amber-800 border-amber-200",
    PROCESSING: "bg-blue-50 text-blue-700 border-blue-200",
    SUCCEEDED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    FAILED: "bg-red-50 text-red-700 border-red-200",
    CANCELLED: "bg-slate-100 text-slate-700 border-slate-200",
};

const REFUND_BADGE: Record<RefundStatus, string> = {
    PENDING: "bg-amber-50 text-amber-800 border-amber-200",
    PROCESSING: "bg-blue-50 text-blue-700 border-blue-200",
    SUCCEEDED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    FAILED: "bg-red-50 text-red-700 border-red-200",
};

export default function AdminPaymentsPage() {
    const [tab, setTab] = useState<"PAYMENTS" | "REFUNDS">("PAYMENTS");

    // Payments state
    const [payments, setPayments] = useState<AdminPayment[]>([]);
    const [paymentSummary, setPaymentSummary] = useState({
        totalPayments: 0,
        totalFareAmount: 0,
        totalTipAmount: 0,
        totalVolume: 0,
    });
    const [paymentMeta, setPaymentMeta] = useState({
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
    });
    const [paymentStatus, setPaymentStatus] = useState<"ALL" | PaymentStatus>("ALL");
    const [paymentMethod, setPaymentMethod] = useState<"ALL" | PaymentMethod>("ALL");
    const [paymentPage, setPaymentPage] = useState(1);

    // Refunds state
    const [refunds, setRefunds] = useState<AdminRefund[]>([]);
    const [refundMeta, setRefundMeta] = useState({
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
    });
    const [refundStatus, setRefundStatus] = useState<"ALL" | RefundStatus>("ALL");
    const [refundPage, setRefundPage] = useState(1);

    // Shared UI state
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [loading, setLoading] = useState(true);
    const [refreshTick, setRefreshTick] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [actionMessage, setActionMessage] = useState<{
        type: "success" | "error";
        text: string;
    } | null>(null);
    const [retryingId, setRetryingId] = useState<string | null>(null);

    const refresh = useCallback(() => {
        setLoading(true);
        setError(null);
        setRefreshTick((prev) => prev + 1);
    }, []);

    useEffect(() => {
        let active = true;

        if (tab === "PAYMENTS") {
            getAdminPayments({
                page: paymentPage,
                limit: 10,
                status: paymentStatus === "ALL" ? undefined : paymentStatus,
                method: paymentMethod === "ALL" ? undefined : paymentMethod,
                search: searchQuery || undefined,
            })
                .then((data) => {
                    if (!active) return;
                    setPayments(data.items);
                    setPaymentSummary(data.summary);
                    setPaymentMeta(data.meta);
                    setError(null);
                })
                .catch((err) => {
                    if (!active) return;
                    setError(
                        err instanceof Error ? err.message : "Failed to load payments.",
                    );
                })
                .finally(() => {
                    if (!active) return;
                    setLoading(false);
                });
        } else {
            getAdminRefunds({
                page: refundPage,
                limit: 10,
                status: refundStatus === "ALL" ? undefined : refundStatus,
                search: searchQuery || undefined,
            })
                .then((data) => {
                    if (!active) return;
                    setRefunds(data.items);
                    setRefundMeta(data.meta);
                    setError(null);
                })
                .catch((err) => {
                    if (!active) return;
                    setError(
                        err instanceof Error ? err.message : "Failed to load refunds.",
                    );
                })
                .finally(() => {
                    if (!active) return;
                    setLoading(false);
                });
        }

        return () => {
            active = false;
        };
    }, [tab, paymentPage, paymentStatus, paymentMethod, refundPage, refundStatus, searchQuery, refreshTick]);

    function switchTab(next: "PAYMENTS" | "REFUNDS") {
        if (next === tab) return;
        setTab(next);
        setLoading(true);
        setError(null);
        setActionMessage(null);
    }

    function handleSearchSubmit(e: React.FormEvent) {
        e.preventDefault();
        setSearchQuery(searchInput.trim());
        setPaymentPage(1);
        setRefundPage(1);
        setLoading(true);
        setError(null);
    }

    function handleClearSearch() {
        setSearchInput("");
        setSearchQuery("");
        setPaymentPage(1);
        setRefundPage(1);
        setLoading(true);
        setError(null);
    }

    async function handleRetryRefund(refund: AdminRefund) {
        try {
            setRetryingId(refund.id);
            setActionMessage(null);
            await retryAdminRefund(refund.id);
            setActionMessage({
                type: "success",
                text: `Refund #${refund.id.slice(0, 8)} queued for retry.`,
            });
            refresh();
        } catch (err) {
            setActionMessage({
                type: "error",
                text:
                    err instanceof Error ? err.message : "Unable to retry this refund.",
            });
        } finally {
            setRetryingId(null);
        }
    }

    const activeMeta = tab === "PAYMENTS" ? paymentMeta : refundMeta;

    return (
        <main className="min-h-full bg-[var(--rf-surface-muted)]">
            <div className="mx-auto max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:py-8 lg:pb-8">
                <Link
                    href="/admin"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--rf-muted)] hover:text-[var(--rf-green-dark)]"
                >
                    <ArrowLeft size={16} />
                    Admin Overview
                </Link>

                <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--rf-green)]/15 text-[var(--rf-green-dark)]">
                                <ShieldCheck size={18} />
                            </span>
                            <p className="text-xs font-bold uppercase tracking-wider text-[var(--rf-green-dark)]">
                                Admin Operations
                            </p>
                        </div>
                        <h1 className="mt-2 text-2xl font-bold tracking-tight text-[var(--rf-midnight)] sm:text-3xl">
                            Payments & Refunds
                        </h1>
                        <p className="mt-1 text-sm text-[var(--rf-muted)]">
                            Audit ride payments, tips, refund status, and retry failed refund jobs.
                        </p>
                    </div>

                    <Button variant="secondary" disabled={loading} onClick={refresh}>
                        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                        Refresh
                    </Button>
                </header>

                {/* Tabs */}
                <div className="mt-6 inline-flex rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-1 shadow-sm">
                    <button
                        type="button"
                        onClick={() => switchTab("PAYMENTS")}
                        className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
                            tab === "PAYMENTS"
                                ? "bg-[var(--rf-midnight)] text-white"
                                : "text-[var(--rf-muted)] hover:text-[var(--rf-midnight)]"
                        }`}
                    >
                        <CreditCard size={16} />
                        Payments
                    </button>
                    <button
                        type="button"
                        onClick={() => switchTab("REFUNDS")}
                        className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition ${
                            tab === "REFUNDS"
                                ? "bg-[var(--rf-midnight)] text-white"
                                : "text-[var(--rf-muted)] hover:text-[var(--rf-midnight)]"
                        }`}
                    >
                        <RotateCcw size={16} />
                        Refunds
                    </button>
                </div>

                {/* Payments Summary KPIs */}
                {tab === "PAYMENTS" && (
                    <section className="mt-5 grid gap-4 sm:grid-cols-3">
                        <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                                <Wallet size={15} className="text-[var(--rf-green-dark)]" />
                                Total Volume
                            </div>
                            <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                                {loading ? "..." : formatCurrency(paymentSummary.totalVolume)}
                            </p>
                            <p className="mt-1 text-xs text-[var(--rf-muted)]">
                                {paymentSummary.totalPayments} matching {paymentSummary.totalPayments === 1 ? "payment" : "payments"}
                            </p>
                        </div>

                        <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                            <p className="text-xs font-semibold text-[var(--rf-muted)]">Ride Fares</p>
                            <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                                {loading ? "..." : formatCurrency(paymentSummary.totalFareAmount)}
                            </p>
                        </div>

                        <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                            <p className="text-xs font-semibold text-[var(--rf-muted)]">Tips Collected</p>
                            <p className="mt-2 text-2xl font-extrabold text-[var(--rf-green-dark)]">
                                {loading ? "..." : formatCurrency(paymentSummary.totalTipAmount)}
                            </p>
                        </div>
                    </section>
                )}

                {/* Feedback Banner */}
                {actionMessage && (
                    <div
                        role={actionMessage.type === "error" ? "alert" : "status"}
                        className={`mt-5 flex items-center justify-between gap-3 rounded-2xl border p-4 text-sm font-medium ${
                            actionMessage.type === "success"
                                ? "border-[var(--rf-green)]/40 bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]"
                                : "border-red-200 bg-red-50 text-red-700"
                        }`}
                    >
                        <div className="flex items-center gap-2">
                            {actionMessage.type === "success" ? (
                                <CheckCircle2 size={18} className="shrink-0" />
                            ) : (
                                <AlertCircle size={18} className="shrink-0" />
                            )}
                            <span>{actionMessage.text}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setActionMessage(null)}
                            aria-label="Dismiss message"
                            className="rounded-full p-1 hover:bg-black/5"
                        >
                            <X size={16} />
                        </button>
                    </div>
                )}

                {/* Search & Filters */}
                <section className="mt-5 space-y-4 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                    <form onSubmit={handleSearchSubmit} className="flex flex-col gap-3 sm:flex-row">
                        <div className="relative flex-1">
                            <Search
                                size={16}
                                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--rf-muted)]"
                            />
                            <input
                                type="text"
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder={
                                    tab === "PAYMENTS"
                                        ? "Search by rider name, email, payment ID, or ride ID..."
                                        : "Search by rider name, email, refund reason, or ride ID..."
                                }
                                aria-label="Search payments or refunds"
                                className="w-full rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface-muted)] py-2.5 pl-10 pr-4 text-sm text-[var(--rf-midnight)] placeholder:text-[var(--rf-muted)] focus:border-[var(--rf-green)] focus:outline-none"
                            />
                        </div>
                        <div className="flex gap-2">
                            <Button type="submit" variant="primary">
                                Search
                            </Button>
                            {searchQuery && (
                                <Button type="button" variant="secondary" onClick={handleClearSearch}>
                                    Clear
                                </Button>
                            )}
                        </div>
                    </form>

                    {tab === "PAYMENTS" ? (
                        <div className="space-y-3">
                            <div className="flex flex-wrap gap-2">
                                {PAYMENT_STATUS_FILTERS.map((s) => (
                                    <button
                                        key={s}
                                        type="button"
                                        onClick={() => {
                                            setPaymentStatus(s);
                                            setPaymentPage(1);
                                            setLoading(true);
                                            setError(null);
                                        }}
                                        className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                                            paymentStatus === s
                                                ? "border-[var(--rf-midnight)] bg-[var(--rf-midnight)] text-white"
                                                : "border-[var(--rf-border)] bg-[var(--rf-surface)] text-[var(--rf-muted)] hover:border-[var(--rf-green)]"
                                        }`}
                                    >
                                        {s === "ALL" ? "All Statuses" : s}
                                    </button>
                                ))}
                            </div>

                            <div className="flex flex-wrap gap-2">
                                {PAYMENT_METHOD_FILTERS.map((m) => (
                                    <button
                                        key={m}
                                        type="button"
                                        onClick={() => {
                                            setPaymentMethod(m);
                                            setPaymentPage(1);
                                            setLoading(true);
                                            setError(null);
                                        }}
                                        className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                                            paymentMethod === m
                                                ? "border-[var(--rf-green-dark)] bg-[var(--rf-green)]/15 text-[var(--rf-green-dark)]"
                                                : "border-[var(--rf-border)] bg-[var(--rf-surface)] text-[var(--rf-muted)] hover:border-[var(--rf-green)]"
                                        }`}
                                    >
                                        {m === "ALL" ? "All Methods" : m}
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {REFUND_STATUS_FILTERS.map((s) => (
                                <button
                                    key={s}
                                    type="button"
                                    onClick={() => {
                                        setRefundStatus(s);
                                        setRefundPage(1);
                                        setLoading(true);
                                        setError(null);
                                    }}
                                    className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                                        refundStatus === s
                                            ? "border-[var(--rf-midnight)] bg-[var(--rf-midnight)] text-white"
                                            : "border-[var(--rf-border)] bg-[var(--rf-surface)] text-[var(--rf-muted)] hover:border-[var(--rf-green)]"
                                    }`}
                                >
                                    {s === "ALL" ? "All Statuses" : s}
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                {/* Loading */}
                {loading && (
                    <div className="mt-6 space-y-3">
                        {[1, 2, 3].map((i) => (
                            <div
                                key={i}
                                className="h-28 animate-pulse rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)]"
                            />
                        ))}
                    </div>
                )}

                {/* Error */}
                {!loading && error && (
                    <section className="mt-6 rounded-3xl border border-red-200 bg-[var(--rf-surface)] p-6 shadow-sm">
                        <div className="flex items-start gap-3">
                            <AlertCircle size={20} className="mt-0.5 shrink-0 text-[var(--rf-danger)]" />
                            <div>
                                <h2 className="font-bold text-[var(--rf-midnight)]">
                                    Unable to load {tab.toLowerCase()}
                                </h2>
                                <p className="mt-1 text-sm text-[var(--rf-muted)]">{error}</p>
                            </div>
                        </div>
                        <Button className="mt-4" variant="primary" onClick={refresh}>
                            Try again
                        </Button>
                    </section>
                )}

                {/* Payments List */}
                {!loading && !error && tab === "PAYMENTS" && (
                    payments.length === 0 ? (
                        <EmptyState
                            title="No payments found"
                            description="Try adjusting your status, method, or search filters."
                        />
                    ) : (
                        <div className="mt-6 space-y-3">
                            {payments.map((p) => (
                                <article
                                    key={p.id}
                                    className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm sm:p-6"
                                >
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="min-w-0 flex-1 space-y-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span
                                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${PAYMENT_BADGE[p.status]}`}
                                                >
                                                    {p.status}
                                                </span>
                                                <span className="rounded-md bg-[var(--rf-surface-muted)] px-2 py-0.5 text-xs font-bold text-[var(--rf-midnight)]">
                                                    {p.method}
                                                </span>
                                                {p.provider && (
                                                    <span className="text-xs font-semibold text-[var(--rf-muted)]">
                                                        {p.provider}
                                                    </span>
                                                )}
                                                <span className="font-mono text-xs text-[var(--rf-muted)]">
                                                    #{p.id.slice(0, 8)}
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--rf-muted)]">
                                                <span>
                                                    <strong className="text-[var(--rf-midnight)]">Rider:</strong>{" "}
                                                    {p.user.name} ({p.user.email})
                                                </span>
                                                <span>
                                                    <strong className="text-[var(--rf-midnight)]">Ride:</strong>{" "}
                                                    #{p.rideId.slice(0, 8)} · {p.ride.rideType} ({p.ride.status})
                                                </span>
                                                <span>{formatDate(p.createdAt)}</span>
                                            </div>

                                            {p.failureReason && (
                                                <p className="text-xs font-medium text-red-700">
                                                    Failure: {p.failureReason}
                                                </p>
                                            )}

                                            {p.refund && (
                                                <p className="text-xs font-semibold text-amber-700">
                                                    Refund: {p.refund.status} ({formatCurrency(p.refund.amount)})
                                                </p>
                                            )}
                                        </div>

                                        <div className="text-left sm:text-right shrink-0">
                                            <p className="text-xl font-extrabold text-[var(--rf-midnight)]">
                                                {formatCurrency(p.totalAmount ?? p.amount)}
                                            </p>
                                            <p className="text-xs text-[var(--rf-muted)]">
                                                Fare {formatCurrency(p.amount)}
                                                {p.tipAmount ? ` + Tip ${formatCurrency(p.tipAmount)}` : ""}
                                            </p>
                                        </div>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )
                )}

                {/* Refunds List */}
                {!loading && !error && tab === "REFUNDS" && (
                    refunds.length === 0 ? (
                        <EmptyState
                            title="No refunds found"
                            description="Cancelled ride refunds will appear here when created."
                        />
                    ) : (
                        <div className="mt-6 space-y-3">
                            {refunds.map((r) => {
                                const canRetry = r.status !== "SUCCEEDED";
                                const isRetrying = retryingId === r.id;

                                return (
                                    <article
                                        key={r.id}
                                        className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm sm:p-6"
                                    >
                                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                            <div className="min-w-0 flex-1 space-y-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span
                                                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${REFUND_BADGE[r.status]}`}
                                                    >
                                                        {r.status}
                                                    </span>
                                                    <span className="font-mono text-xs text-[var(--rf-muted)]">
                                                        #{r.id.slice(0, 8)}
                                                    </span>
                                                    {r.job && (
                                                        <span className="rounded-md bg-[var(--rf-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--rf-muted)]">
                                                            Job: {r.job.status} ({r.job.attempts}/{r.job.maxAttempts})
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--rf-muted)]">
                                                    <span>
                                                        <strong className="text-[var(--rf-midnight)]">Rider:</strong>{" "}
                                                        {r.user.name} ({r.user.email})
                                                    </span>
                                                    <span>
                                                        <strong className="text-[var(--rf-midnight)]">Ride:</strong>{" "}
                                                        #{r.rideId.slice(0, 8)} ({r.payment.method})
                                                    </span>
                                                    <span>{formatDate(r.createdAt)}</span>
                                                </div>

                                                {r.reason && (
                                                    <p className="text-xs text-[var(--rf-muted)]">
                                                        <strong className="text-[var(--rf-midnight)]">Reason:</strong> {r.reason}
                                                    </p>
                                                )}

                                                {(r.failureReason || r.job?.lastError) && (
                                                    <p className="text-xs font-medium text-red-700">
                                                        Error: {r.failureReason ?? r.job?.lastError}
                                                    </p>
                                                )}
                                            </div>

                                            <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end shrink-0">
                                                <p className="text-xl font-extrabold text-[var(--rf-midnight)]">
                                                    {formatCurrency(r.amount)}
                                                </p>

                                                {canRetry && (
                                                    <Button
                                                        variant="secondary"
                                                        disabled={isRetrying}
                                                        onClick={() => void handleRetryRefund(r)}
                                                        className="min-h-9 px-3 text-xs"
                                                    >
                                                        {isRetrying ? (
                                                            <>
                                                                <Loader2 size={14} className="animate-spin" />
                                                                Retrying...
                                                            </>
                                                        ) : (
                                                            <>
                                                                <RotateCcw size={14} />
                                                                Retry Refund
                                                            </>
                                                        )}
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    </article>
                                );
                            })}
                        </div>
                    )
                )}

                {/* Pagination */}
                {!loading && !error && activeMeta.totalPages > 1 && (
                    <div className="mt-6 flex items-center justify-between rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface)] px-4 py-3 text-sm">
                        <span className="text-xs text-[var(--rf-muted)]">
                            Page <strong className="text-[var(--rf-midnight)]">{activeMeta.page}</strong> of{" "}
                            <strong className="text-[var(--rf-midnight)]">{activeMeta.totalPages}</strong> ({activeMeta.total} total)
                        </span>
                        <div className="flex gap-2">
                            <Button
                                variant="secondary"
                                disabled={!activeMeta.hasPreviousPage || loading}
                                onClick={() => {
                                    setLoading(true);
                                    if (tab === "PAYMENTS") {
                                        setPaymentPage((p) => Math.max(1, p - 1));
                                    } else {
                                        setRefundPage((p) => Math.max(1, p - 1));
                                    }
                                }}
                                className="min-h-9 px-3 text-xs"
                            >
                                <ChevronLeft size={14} />
                                Prev
                            </Button>
                            <Button
                                variant="secondary"
                                disabled={!activeMeta.hasNextPage || loading}
                                onClick={() => {
                                    setLoading(true);
                                    if (tab === "PAYMENTS") {
                                        setPaymentPage((p) => p + 1);
                                    } else {
                                        setRefundPage((p) => p + 1);
                                    }
                                }}
                                className="min-h-9 px-3 text-xs"
                            >
                                Next
                                <ChevronRight size={14} />
                            </Button>
                        </div>
                    </div>
                )}
            </div>
        </main>
    );
}

function EmptyState({ title, description }: { title: string; description: string }) {
    return (
        <section className="mt-6 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-10 text-center shadow-sm">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                <CreditCard size={26} />
            </div>
            <h2 className="mt-4 text-lg font-bold text-[var(--rf-midnight)]">{title}</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--rf-muted)]">{description}</p>
        </section>
    );
}

function formatCurrency(value: number) {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: value % 1 === 0 ? 0 : 2,
    }).format(value);
}

function formatDate(value: string) {
    try {
        return new Intl.DateTimeFormat("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
        }).format(new Date(value));
    } catch {
        return String(value);
    }
}
