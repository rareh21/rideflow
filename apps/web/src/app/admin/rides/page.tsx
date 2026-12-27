"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
    AlertCircle,
    ArrowLeft,
    Car,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock3,
    Eye,
    Loader2,
    MapPin,
    RefreshCw,
    Search,
    ShieldCheck,
    UserCheck,
    X,
    XCircle,
} from "lucide-react";

import {
    cancelRide,
    getAdminRides,
    getRide,
    matchRideDriver,
    type AdminRide,
    type CancellationReason,
    type Ride,
    type RideStatus,
} from "@/lib/rides";
import { Button } from "@/components/ui/button";
import { formatDistanceKm } from "@/lib/driver-location";

const STATUS_FILTERS: Array<"ALL" | RideStatus> = [
    "ALL",
    "SEARCHING_DRIVER",
    "DRIVER_ASSIGNED",
    "DRIVER_ARRIVING",
    "DRIVER_ARRIVED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
];

const STATUS_META: Record<RideStatus, { label: string; badgeClass: string }> = {
    REQUESTED: {
        label: "Requested",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    },
    SEARCHING_DRIVER: {
        label: "Searching Driver",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    },
    DRIVER_ASSIGNED: {
        label: "Driver Assigned",
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    },
    DRIVER_ARRIVING: {
        label: "Arriving",
        badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    },
    DRIVER_ARRIVED: {
        label: "Arrived",
        badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200",
    },
    IN_PROGRESS: {
        label: "In Progress",
        badgeClass: "bg-[var(--rf-green)]/15 text-[var(--rf-green-dark)] border-[var(--rf-green)]/30",
    },
    COMPLETED: {
        label: "Completed",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    CANCELLED: {
        label: "Cancelled",
        badgeClass: "bg-red-50 text-red-700 border-red-200",
    },
};

const ADMIN_CANCEL_REASONS: Array<{ value: CancellationReason; label: string }> = [
    { value: "DRIVER_UNAVAILABLE", label: "No driver available / driver issue" },
    { value: "OTHER", label: "Operations override / stuck trip" },
    { value: "ACCIDENTAL_REQUEST", label: "Duplicate or accidental request" },
    { value: "WRONG_PICKUP_LOCATION", label: "Invalid pickup location" },
];

export default function AdminRidesPage() {
    const [rides, setRides] = useState<AdminRide[]>([]);
    const [meta, setMeta] = useState({
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
    });
    const [statusFilter, setStatusFilter] = useState<"ALL" | RideStatus>("ALL");
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [page, setPage] = useState(1);

    const [loading, setLoading] = useState(true);
    const [refreshTick, setRefreshTick] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [actionMessage, setActionMessage] = useState<{
        type: "success" | "error";
        text: string;
    } | null>(null);

    const [processingId, setProcessingId] = useState<string | null>(null);

    const [selectedRide, setSelectedRide] = useState<Ride | null>(null);
    const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);

    const [cancellingRide, setCancellingRide] = useState<AdminRide | null>(null);
    const [cancelReason, setCancelReason] = useState<CancellationReason>("OTHER");
    const [cancelNote, setCancelNote] = useState("");
    const [cancelError, setCancelError] = useState<string | null>(null);

    const refresh = useCallback(() => {
        setLoading(true);
        setError(null);
        setRefreshTick((prev) => prev + 1);
    }, []);

    useEffect(() => {
        let active = true;

        getAdminRides({
            page,
            limit: 10,
            status: statusFilter === "ALL" ? undefined : statusFilter,
            search: searchQuery || undefined,
        })
            .then((data) => {
                if (!active) return;
                setRides(data.items);
                setMeta(data.meta);
                setError(null);
            })
            .catch((err) => {
                if (!active) return;
                setError(
                    err instanceof Error ? err.message : "Failed to load platform rides.",
                );
            })
            .finally(() => {
                if (!active) return;
                setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [page, statusFilter, searchQuery, refreshTick]);

    function handleStatusChange(next: "ALL" | RideStatus) {
        setStatusFilter(next);
        setPage(1);
        setLoading(true);
        setError(null);
    }

    function handleSearchSubmit(e: React.FormEvent) {
        e.preventDefault();
        setSearchQuery(searchInput.trim());
        setPage(1);
        setLoading(true);
        setError(null);
    }

    function handleClearSearch() {
        setSearchInput("");
        setSearchQuery("");
        setPage(1);
        setLoading(true);
        setError(null);
    }

    async function handleMatchDriver(ride: AdminRide) {
        try {
            setProcessingId(ride.id);
            setActionMessage(null);
            await matchRideDriver(ride.id);
            setActionMessage({
                type: "success",
                text: `Driver assigned to ride #${ride.id.slice(0, 8)}.`,
            });
            refresh();
        } catch (err) {
            setActionMessage({
                type: "error",
                text:
                    err instanceof Error
                        ? err.message
                        : "Unable to match a driver to this ride.",
            });
        } finally {
            setProcessingId(null);
        }
    }

    async function handleInspectRide(rideId: string) {
        try {
            setDetailLoadingId(rideId);
            setActionMessage(null);
            const fullRide = await getRide(rideId);
            setSelectedRide(fullRide);
        } catch (err) {
            setActionMessage({
                type: "error",
                text: err instanceof Error ? err.message : "Unable to load ride details.",
            });
        } finally {
            setDetailLoadingId(null);
        }
    }

    async function handleConfirmAdminCancel(e: React.FormEvent) {
        e.preventDefault();
        if (!cancellingRide) return;

        try {
            setProcessingId(cancellingRide.id);
            setCancelError(null);
            setActionMessage(null);
            await cancelRide(
                cancellingRide.id,
                cancelReason,
                cancelNote.trim() || "Cancelled by admin",
            );
            const cancelledId = cancellingRide.id;
            setCancellingRide(null);
            setCancelNote("");
            setCancelReason("OTHER");
            setActionMessage({
                type: "success",
                text: `Ride #${cancelledId.slice(0, 8)} cancelled. Any assigned driver was released.`,
            });
            refresh();
        } catch (err) {
            setCancelError(
                err instanceof Error ? err.message : "Unable to cancel this ride.",
            );
        } finally {
            setProcessingId(null);
        }
    }

    const activeOnPage = rides.filter(
        (r) => r.status !== "COMPLETED" && r.status !== "CANCELLED",
    ).length;
    const searchingOnPage = rides.filter((r) => r.status === "SEARCHING_DRIVER").length;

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
                            Platform Rides
                        </h1>
                        <p className="mt-1 text-sm text-[var(--rf-muted)]">
                            Monitor active and historical trips, match waiting rides, inspect details, or cancel stuck rides.
                        </p>
                    </div>

                    <Button
                        variant="secondary"
                        disabled={loading}
                        onClick={refresh}
                        className="shrink-0"
                    >
                        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                        Refresh
                    </Button>
                </header>

                {/* Metrics */}
                <section className="mt-6 grid gap-4 sm:grid-cols-3">
                    <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                            <Car size={15} className="text-[var(--rf-green-dark)]" />
                            Matching Rides
                        </div>
                        <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                            {loading ? "..." : meta.total}
                        </p>
                    </div>

                    <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                            <Clock3 size={15} className="text-amber-600" />
                            Waiting on Page
                        </div>
                        <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                            {loading ? "..." : searchingOnPage}
                        </p>
                    </div>

                    <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                            <UserCheck size={15} className="text-blue-600" />
                            Active on Page
                        </div>
                        <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                            {loading ? "..." : activeOnPage}
                        </p>
                    </div>
                </section>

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

                {/* Search & Status Filters */}
                <section className="mt-6 space-y-4 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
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
                                placeholder="Search by pickup, destination, rider, or driver..."
                                aria-label="Search platform rides"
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

                    <div className="flex flex-wrap gap-2">
                        {STATUS_FILTERS.map((status) => {
                            const selected = statusFilter === status;
                            const label = status === "ALL" ? "All" : STATUS_META[status].label;
                            return (
                                <button
                                    key={status}
                                    type="button"
                                    onClick={() => handleStatusChange(status)}
                                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                                        selected
                                            ? "border-[var(--rf-midnight)] bg-[var(--rf-midnight)] text-white"
                                            : "border-[var(--rf-border)] bg-[var(--rf-surface)] text-[var(--rf-muted)] hover:border-[var(--rf-green)] hover:text-[var(--rf-midnight)]"
                                    }`}
                                >
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                </section>

                {/* Content */}
                {loading && (
                    <div className="mt-6 space-y-4">
                        {[1, 2, 3].map((i) => (
                            <div
                                key={i}
                                className="h-36 animate-pulse rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)]"
                            />
                        ))}
                    </div>
                )}

                {!loading && error && (
                    <section className="mt-6 rounded-3xl border border-red-200 bg-[var(--rf-surface)] p-6 shadow-sm">
                        <div className="flex items-start gap-3">
                            <AlertCircle size={20} className="mt-0.5 shrink-0 text-[var(--rf-danger)]" />
                            <div>
                                <h2 className="font-bold text-[var(--rf-midnight)]">Unable to load rides</h2>
                                <p className="mt-1 text-sm text-[var(--rf-muted)]">{error}</p>
                            </div>
                        </div>
                        <Button className="mt-4" variant="primary" onClick={refresh}>
                            Try again
                        </Button>
                    </section>
                )}

                {!loading && !error && rides.length === 0 && (
                    <section className="mt-6 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-10 text-center shadow-sm">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                            <Car size={26} />
                        </div>
                        <h2 className="mt-4 text-lg font-bold text-[var(--rf-midnight)]">
                            No rides found
                        </h2>
                        <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--rf-muted)]">
                            Try clearing your search query or switching to a different status filter.
                        </p>
                    </section>
                )}

                {!loading && !error && rides.length > 0 && (
                    <div className="mt-6 space-y-4">
                        {rides.map((ride) => {
                            const statusMeta = STATUS_META[ride.status];
                            const canCancel = ride.status !== "COMPLETED" && ride.status !== "CANCELLED";
                            const canMatch = ride.status === "SEARCHING_DRIVER";
                            const isBusy = processingId === ride.id;

                            return (
                                <article
                                    key={ride.id}
                                    className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm sm:p-6"
                                >
                                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="min-w-0 flex-1 space-y-3">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span
                                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusMeta.badgeClass}`}
                                                >
                                                    {statusMeta.label}
                                                </span>
                                                <span className="rounded-md bg-[var(--rf-surface-muted)] px-2 py-0.5 text-xs font-bold text-[var(--rf-midnight)]">
                                                    {ride.rideType}
                                                </span>
                                                <span className="text-xs font-mono text-[var(--rf-muted)]">
                                                    #{ride.id.slice(0, 8)}
                                                </span>
                                                <span className="text-xs text-[var(--rf-muted)]">
                                                    · {formatDate(ride.createdAt)}
                                                </span>
                                            </div>

                                            <div className="space-y-1.5 text-sm">
                                                <div className="flex items-start gap-2">
                                                    <MapPin size={15} className="mt-0.5 shrink-0 text-[var(--rf-green-dark)]" />
                                                    <span className="font-semibold text-[var(--rf-midnight)]">
                                                        {ride.pickupLocation.label}
                                                    </span>
                                                </div>
                                                <div className="flex items-start gap-2">
                                                    <MapPin size={15} className="mt-0.5 shrink-0 text-[var(--rf-midnight)]" />
                                                    <span className="text-[var(--rf-muted)]">
                                                        {ride.destinationLocation.label}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--rf-muted)]">
                                                <span>
                                                    <strong className="text-[var(--rf-midnight)]">Rider:</strong>{" "}
                                                    {ride.rider?.name ?? "Unknown"}
                                                </span>
                                                <span>
                                                    <strong className="text-[var(--rf-midnight)]">Driver:</strong>{" "}
                                                    {ride.driver?.user?.name ?? "Unassigned"}
                                                </span>
                                                <span>
                                                    <strong className="text-[var(--rf-midnight)]">Fare:</strong>{" "}
                                                    ₹{ride.estimatedFare}
                                                    {ride.payment?.tipAmount ? ` (+₹${ride.payment.tipAmount} tip)` : ""}
                                                </span>
                                                {ride.payment && (
                                                    <span>
                                                        <strong className="text-[var(--rf-midnight)]">Payment:</strong>{" "}
                                                        {ride.payment.status} ({ride.payment.method})
                                                    </span>
                                                )}
                                                {ride.refund && (
                                                    <span className="text-amber-700">
                                                        <strong>Refund:</strong> {ride.refund.status} (₹{ride.refund.amount})
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 sm:flex-col sm:items-stretch sm:shrink-0">
                                            <Button
                                                variant="secondary"
                                                disabled={detailLoadingId === ride.id}
                                                onClick={() => void handleInspectRide(ride.id)}
                                                className="min-h-10 text-xs"
                                            >
                                                {detailLoadingId === ride.id ? (
                                                    <Loader2 size={14} className="animate-spin" />
                                                ) : (
                                                    <Eye size={14} />
                                                )}
                                                Details
                                            </Button>

                                            {canMatch && (
                                                <Button
                                                    variant="primary"
                                                    disabled={isBusy}
                                                    onClick={() => void handleMatchDriver(ride)}
                                                    className="min-h-10 text-xs"
                                                >
                                                    {isBusy ? (
                                                        <Loader2 size={14} className="animate-spin" />
                                                    ) : (
                                                        <UserCheck size={14} />
                                                    )}
                                                    Match Driver
                                                </Button>
                                            )}

                                            {canCancel && (
                                                <Button
                                                    variant="danger"
                                                    disabled={isBusy}
                                                    onClick={() => {
                                                        setCancelError(null);
                                                        setCancelReason("OTHER");
                                                        setCancelNote("");
                                                        setCancellingRide(ride);
                                                    }}
                                                    className="min-h-10 text-xs"
                                                >
                                                    <XCircle size={14} />
                                                    Cancel Ride
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            );
                        })}

                        {/* Pagination */}
                        {meta.totalPages > 1 && (
                            <div className="flex items-center justify-between rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface)] px-4 py-3 text-sm">
                                <span className="text-xs text-[var(--rf-muted)]">
                                    Page <strong className="text-[var(--rf-midnight)]">{meta.page}</strong> of{" "}
                                    <strong className="text-[var(--rf-midnight)]">{meta.totalPages}</strong> ({meta.total} total)
                                </span>
                                <div className="flex gap-2">
                                    <Button
                                        variant="secondary"
                                        disabled={!meta.hasPreviousPage || loading}
                                        onClick={() => {
                                            setLoading(true);
                                            setPage((p) => Math.max(1, p - 1));
                                        }}
                                        className="min-h-9 px-3 text-xs"
                                    >
                                        <ChevronLeft size={14} />
                                        Prev
                                    </Button>
                                    <Button
                                        variant="secondary"
                                        disabled={!meta.hasNextPage || loading}
                                        onClick={() => {
                                            setLoading(true);
                                            setPage((p) => p + 1);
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
                )}
            </div>

            {/* Admin Cancel Modal */}
            {cancellingRide && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="admin-cancel-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
                >
                    <div className="relative w-full max-w-md rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-6 shadow-2xl">
                        <button
                            type="button"
                            disabled={processingId === cancellingRide.id}
                            onClick={() => setCancellingRide(null)}
                            aria-label="Close cancel dialog"
                            className="absolute right-5 top-5 rounded-full p-2 text-[var(--rf-muted)] hover:bg-gray-100"
                        >
                            <X size={18} />
                        </button>

                        <h2 id="admin-cancel-title" className="text-lg font-bold text-[var(--rf-midnight)]">
                            Cancel Ride #{cancellingRide.id.slice(0, 8)}
                        </h2>
                        <p className="mt-1 text-xs text-[var(--rf-muted)]">
                            Cancelling will release any assigned driver back to available and notify both rider and driver.
                        </p>

                        {cancelError && (
                            <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                                {cancelError}
                            </div>
                        )}

                        <form onSubmit={handleConfirmAdminCancel} className="mt-4 space-y-4">
                            <div>
                                <label htmlFor="admin-cancel-reason" className="block text-xs font-semibold text-[var(--rf-muted)]">
                                    Reason
                                </label>
                                <select
                                    id="admin-cancel-reason"
                                    value={cancelReason}
                                    onChange={(e) => setCancelReason(e.target.value as CancellationReason)}
                                    className="mt-1 w-full rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-3 text-sm text-[var(--rf-midnight)] focus:border-[var(--rf-green)] focus:outline-none"
                                >
                                    {ADMIN_CANCEL_REASONS.map((r) => (
                                        <option key={r.value} value={r.value}>
                                            {r.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label htmlFor="admin-cancel-note" className="block text-xs font-semibold text-[var(--rf-muted)]">
                                    Admin note
                                </label>
                                <textarea
                                    id="admin-cancel-note"
                                    rows={2}
                                    maxLength={500}
                                    value={cancelNote}
                                    onChange={(e) => setCancelNote(e.target.value)}
                                    placeholder="Explain why this ride is being cancelled..."
                                    className="mt-1 w-full rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-3 text-sm text-[var(--rf-midnight)] focus:border-[var(--rf-green)] focus:outline-none"
                                />
                            </div>

                            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={processingId === cancellingRide.id}
                                    onClick={() => setCancellingRide(null)}
                                >
                                    Keep Ride
                                </Button>
                                <Button
                                    type="submit"
                                    variant="danger"
                                    disabled={processingId === cancellingRide.id}
                                >
                                    {processingId === cancellingRide.id ? (
                                        <>
                                            <Loader2 size={15} className="animate-spin" />
                                            Cancelling...
                                        </>
                                    ) : (
                                        "Confirm Cancel"
                                    )}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Ride Detail Modal */}
            {selectedRide && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="admin-ride-detail-title"
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
                >
                    <div className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-6 shadow-2xl">
                        <button
                            type="button"
                            onClick={() => setSelectedRide(null)}
                            aria-label="Close ride details"
                            className="absolute right-5 top-5 rounded-full p-2 text-[var(--rf-muted)] hover:bg-gray-100"
                        >
                            <X size={18} />
                        </button>

                        <p className="text-xs font-bold uppercase tracking-wider text-[var(--rf-green-dark)]">
                            Ride Details
                        </p>
                        <h2 id="admin-ride-detail-title" className="mt-1 text-lg font-bold text-[var(--rf-midnight)]">
                            #{selectedRide.id.slice(0, 8)} · {STATUS_META[selectedRide.status].label}
                        </h2>

                        <dl className="mt-5 space-y-3 text-sm">
                            <DetailRow label="Ride ID" value={selectedRide.id} mono />
                            <DetailRow label="Type" value={selectedRide.rideType} />
                            <DetailRow label="Rider" value={selectedRide.rider?.name ?? "Unknown"} />
                            <DetailRow label="Rider Email" value={selectedRide.rider?.email ?? "—"} />
                            <DetailRow label="Driver" value={selectedRide.driver?.user?.name ?? "Unassigned"} />
                            <DetailRow
                                label="Vehicle"
                                value={
                                    selectedRide.driver?.vehicle
                                        ? `${selectedRide.driver.vehicle.make} ${selectedRide.driver.vehicle.model} (${selectedRide.driver.vehicle.plateNumber})`
                                        : "—"
                                }
                            />
                            <DetailRow label="Pickup" value={selectedRide.pickupLocation.label} />
                            <DetailRow label="Destination" value={selectedRide.destinationLocation.label} />
                            <DetailRow label="Distance" value={`${formatDistanceKm(selectedRide.estimatedDistanceKm)} km`} />
                            <DetailRow label="Duration" value={`${selectedRide.estimatedDurationMinutes} min`} />
                            <DetailRow label="Estimated Fare" value={`₹${selectedRide.estimatedFare}`} />
                            <DetailRow label="Payment Method" value={selectedRide.paymentMethod ?? "—"} />
                            <DetailRow label="Created" value={formatDate(selectedRide.createdAt)} />
                            {selectedRide.cancellationReason && (
                                <>
                                    <DetailRow label="Cancel Reason" value={selectedRide.cancellationReason} />
                                    <DetailRow label="Cancel Note" value={selectedRide.cancellationNote ?? "—"} />
                                </>
                            )}
                        </dl>

                        <div className="mt-6 flex justify-end">
                            <Button variant="secondary" onClick={() => setSelectedRide(null)}>
                                Close
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </main>
    );
}

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
    return (
        <div className="flex flex-col gap-0.5 rounded-xl bg-[var(--rf-surface-muted)] px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <dt className="text-xs font-semibold text-[var(--rf-muted)]">{label}</dt>
            <dd className={`text-xs font-semibold text-[var(--rf-midnight)] sm:text-right ${mono ? "font-mono" : ""}`}>
                {value}
            </dd>
        </div>
    );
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
