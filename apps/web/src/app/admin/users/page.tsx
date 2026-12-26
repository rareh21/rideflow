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
    Loader2,
    Power,
    RefreshCw,
    Search,
    ShieldCheck,
    UserCheck,
    Users,
    X,
} from "lucide-react";

import { getAdminUsers, type AdminUser } from "@/lib/users";
import { updateDriverStatusByAdmin } from "@/lib/drivers";
import type { UserRole } from "@/types/auth";
import { Button } from "@/components/ui/button";

const ROLE_FILTERS: Array<"ALL" | UserRole> = ["ALL", "RIDER", "DRIVER", "ADMIN"];

const ROLE_BADGE: Record<UserRole, string> = {
    RIDER: "bg-blue-50 text-blue-700 border-blue-200",
    DRIVER: "bg-[var(--rf-green)]/15 text-[var(--rf-green-dark)] border-[var(--rf-green)]/30",
    ADMIN: "bg-purple-50 text-purple-700 border-purple-200",
};

const DRIVER_STATUS_BADGE: Record<"OFFLINE" | "AVAILABLE" | "BUSY", string> = {
    OFFLINE: "bg-slate-100 text-slate-700 border-slate-200",
    AVAILABLE: "bg-emerald-50 text-emerald-700 border-emerald-200",
    BUSY: "bg-amber-50 text-amber-800 border-amber-200",
};

export default function AdminUsersPage() {
    const [users, setUsers] = useState<AdminUser[]>([]);
    const [meta, setMeta] = useState({
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
    });
    const [roleFilter, setRoleFilter] = useState<"ALL" | UserRole>("ALL");
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [page, setPage] = useState(1);

    const [loading, setLoading] = useState(true);
    const [refreshTick, setRefreshTick] = useState(0);
    const [error, setError] = useState<string | null>(null);
    const [updatingDriverId, setUpdatingDriverId] = useState<string | null>(null);
    const [actionMessage, setActionMessage] = useState<{
        type: "success" | "error";
        text: string;
    } | null>(null);

    async function handleToggleDriverStatus(
        user: AdminUser,
        nextStatus: "OFFLINE" | "AVAILABLE",
    ) {
        if (!user.driver) return;

        try {
            setUpdatingDriverId(user.driver.id);
            setActionMessage(null);
            await updateDriverStatusByAdmin(user.driver.id, nextStatus);

            setUsers((prev) =>
                prev.map((item) =>
                    item.id === user.id && item.driver
                        ? { ...item, driver: { ...item.driver, status: nextStatus } }
                        : item,
                ),
            );
            setActionMessage({
                type: "success",
                text: `${user.name} is now ${nextStatus}.`,
            });
        } catch (err) {
            setActionMessage({
                type: "error",
                text:
                    err instanceof Error
                        ? err.message
                        : "Unable to update driver status.",
            });
        } finally {
            setUpdatingDriverId(null);
        }
    }

    const refresh = useCallback(() => {
        setLoading(true);
        setError(null);
        setRefreshTick((prev) => prev + 1);
    }, []);

    useEffect(() => {
        let active = true;

        getAdminUsers({
            page,
            limit: 10,
            role: roleFilter === "ALL" ? undefined : roleFilter,
            search: searchQuery || undefined,
        })
            .then((data) => {
                if (!active) return;
                setUsers(data.items);
                setMeta(data.meta);
                setError(null);
            })
            .catch((err) => {
                if (!active) return;
                setError(
                    err instanceof Error ? err.message : "Failed to load platform users.",
                );
            })
            .finally(() => {
                if (!active) return;
                setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [page, roleFilter, searchQuery, refreshTick]);

    function handleRoleChange(next: "ALL" | UserRole) {
        setRoleFilter(next);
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

    const driversOnPage = users.filter((u) => u.role === "DRIVER").length;
    const ridersOnPage = users.filter((u) => u.role === "RIDER").length;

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
                            Users & Drivers
                        </h1>
                        <p className="mt-1 text-sm text-[var(--rf-muted)]">
                            Browse riders, approved drivers, vehicles, availability statuses, and driver verification states.
                        </p>
                    </div>

                    <Button variant="secondary" disabled={loading} onClick={refresh}>
                        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                        Refresh
                    </Button>
                </header>

                {/* Metrics */}
                <section className="mt-6 grid gap-4 sm:grid-cols-3">
                    <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                            <Users size={15} className="text-[var(--rf-green-dark)]" />
                            Matching Users
                        </div>
                        <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                            {loading ? "..." : meta.total}
                        </p>
                    </div>

                    <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                            <Car size={15} className="text-emerald-600" />
                            Drivers on Page
                        </div>
                        <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                            {loading ? "..." : driversOnPage}
                        </p>
                    </div>

                    <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                            <UserCheck size={15} className="text-blue-600" />
                            Riders on Page
                        </div>
                        <p className="mt-2 text-2xl font-extrabold text-[var(--rf-midnight)]">
                            {loading ? "..." : ridersOnPage}
                        </p>
                    </div>
                </section>

                {/* Action Feedback */}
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

                {/* Filters */}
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
                                placeholder="Search by name or email..."
                                aria-label="Search platform users"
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
                        {ROLE_FILTERS.map((role) => {
                            const selected = roleFilter === role;
                            return (
                                <button
                                    key={role}
                                    type="button"
                                    onClick={() => handleRoleChange(role)}
                                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                                        selected
                                            ? "border-[var(--rf-midnight)] bg-[var(--rf-midnight)] text-white"
                                            : "border-[var(--rf-border)] bg-[var(--rf-surface)] text-[var(--rf-muted)] hover:border-[var(--rf-green)] hover:text-[var(--rf-midnight)]"
                                    }`}
                                >
                                    {role === "ALL" ? "All Roles" : role}
                                </button>
                            );
                        })}
                    </div>
                </section>

                {/* Loading */}
                {loading && (
                    <div className="mt-6 space-y-3">
                        {[1, 2, 3].map((i) => (
                            <div
                                key={i}
                                className="h-24 animate-pulse rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)]"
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
                                <h2 className="font-bold text-[var(--rf-midnight)]">Unable to load users</h2>
                                <p className="mt-1 text-sm text-[var(--rf-muted)]">{error}</p>
                            </div>
                        </div>
                        <Button className="mt-4" variant="primary" onClick={refresh}>
                            Try again
                        </Button>
                    </section>
                )}

                {/* Empty */}
                {!loading && !error && users.length === 0 && (
                    <section className="mt-6 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-10 text-center shadow-sm">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                            <Users size={26} />
                        </div>
                        <h2 className="mt-4 text-lg font-bold text-[var(--rf-midnight)]">
                            No users found
                        </h2>
                        <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--rf-muted)]">
                            Try clearing your search or choosing a different role filter.
                        </p>
                    </section>
                )}

                {/* Users List */}
                {!loading && !error && users.length > 0 && (
                    <div className="mt-6 space-y-3">
                        {users.map((user) => (
                            <article
                                key={user.id}
                                className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm sm:p-6"
                            >
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="text-base font-bold text-[var(--rf-midnight)]">
                                                {user.name}
                                            </h2>
                                            <span
                                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${ROLE_BADGE[user.role]}`}
                                            >
                                                {user.role}
                                            </span>
                                            {user.driver && (
                                                <span
                                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${DRIVER_STATUS_BADGE[user.driver.status]}`}
                                                >
                                                    {user.driver.status}
                                                </span>
                                            )}
                                            {user.driverApplication && user.role !== "DRIVER" && (
                                                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800">
                                                    App: {user.driverApplication.status}
                                                </span>
                                            )}
                                        </div>

                                        <p className="mt-1 text-sm text-[var(--rf-muted)]">{user.email}</p>

                                        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--rf-muted)]">
                                            <span>
                                                <strong className="text-[var(--rf-midnight)]">Rider trips:</strong>{" "}
                                                {user.riderTripsCount}
                                            </span>
                                            {user.driver?.licenseNumber && (
                                                <span>
                                                    <strong className="text-[var(--rf-midnight)]">License:</strong>{" "}
                                                    {user.driver.licenseNumber}
                                                </span>
                                            )}
                                            {user.driver?.vehicle && (
                                                <span>
                                                    <strong className="text-[var(--rf-midnight)]">Vehicle:</strong>{" "}
                                                    {user.driver.vehicle.make} {user.driver.vehicle.model} ({user.driver.vehicle.plateNumber})
                                                </span>
                                            )}
                                            <span>
                                                <strong className="text-[var(--rf-midnight)]">Joined:</strong>{" "}
                                                {formatDate(user.createdAt)}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                                        {user.driver && user.driver.status === "AVAILABLE" && (
                                            <Button
                                                variant="danger"
                                                disabled={updatingDriverId === user.driver.id}
                                                onClick={() => void handleToggleDriverStatus(user, "OFFLINE")}
                                                className="min-h-9 px-3 text-xs"
                                            >
                                                {updatingDriverId === user.driver.id ? (
                                                    <Loader2 size={14} className="animate-spin" />
                                                ) : (
                                                    <Power size={14} />
                                                )}
                                                Force Offline
                                            </Button>
                                        )}

                                        {user.driver && user.driver.status === "OFFLINE" && (
                                            <Button
                                                variant="secondary"
                                                disabled={updatingDriverId === user.driver.id}
                                                onClick={() => void handleToggleDriverStatus(user, "AVAILABLE")}
                                                className="min-h-9 px-3 text-xs"
                                            >
                                                {updatingDriverId === user.driver.id ? (
                                                    <Loader2 size={14} className="animate-spin" />
                                                ) : (
                                                    <Power size={14} />
                                                )}
                                                Set Available
                                            </Button>
                                        )}

                                        {user.driver && user.driver.status === "BUSY" && (
                                            <Link href="/admin/rides">
                                                <Button variant="secondary" className="min-h-9 px-3 text-xs">
                                                    Active Ride
                                                </Button>
                                            </Link>
                                        )}

                                        {user.driverApplication?.status === "PENDING" && (
                                            <Link href="/admin/driver-applications">
                                                <Button variant="secondary" className="min-h-9 px-3 text-xs">
                                                    Review Application
                                                </Button>
                                            </Link>
                                        )}
                                    </div>
                                </div>
                            </article>
                        ))}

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
        </main>
    );
}

function formatDate(value: string) {
    try {
        return new Intl.DateTimeFormat("en-IN", {
            dateStyle: "medium",
        }).format(new Date(value));
    } catch {
        return String(value);
    }
}
