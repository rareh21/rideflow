"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
    AlertCircle,
    ArrowLeft,
    Banknote,
    CalendarDays,
    Car,
    ChevronRight,
    CreditCard,
    Info,
    MapPin,
    RefreshCw,
    Smartphone,
    TrendingUp,
    Wallet,
} from "lucide-react";

import { getDriverEarnings, type DriverEarningsSummary } from "@/lib/drivers";
import { formatDistanceKm } from "@/lib/driver-location";
import { Button } from "@/components/ui/button";

export default function DriverEarningsPage() {
    const [earnings, setEarnings] = useState<DriverEarningsSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshTick, setRefreshTick] = useState(0);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(() => {
        setLoading(true);
        setError(null);
        setRefreshTick((prev) => prev + 1);
    }, []);

    useEffect(() => {
        let active = true;

        getDriverEarnings()
            .then((data) => {
                if (!active) return;
                setEarnings(data);
                setError(null);
            })
            .catch((err) => {
                if (!active) return;
                setError(
                    err instanceof Error ? err.message : "Unable to load driver earnings.",
                );
            })
            .finally(() => {
                if (!active) return;
                setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [refreshTick]);

    return (
        <main className="min-h-full bg-[var(--rf-surface-muted)]">
            <div className="mx-auto max-w-5xl px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:py-8 lg:pb-8">
                <Link
                    href="/driver"
                    className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--rf-muted)] hover:text-[var(--rf-green-dark)]"
                >
                    <ArrowLeft size={16} />
                    Driver Dashboard
                </Link>

                <header className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[var(--rf-green-dark)]">
                            Driver Portal
                        </p>
                        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--rf-midnight)] sm:text-3xl">
                            Earnings Summary
                        </h1>
                        <p className="mt-1 text-sm text-[var(--rf-muted)]">
                            Track completed trip fares, rider tips, and payment method breakdown.
                        </p>
                    </div>

                    <Button variant="secondary" disabled={loading} onClick={refresh}>
                        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                        Refresh
                    </Button>
                </header>

                {/* Demo Notice */}
                <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface)] px-4 py-3 text-xs text-[var(--rf-muted)]">
                    <Info size={15} className="mt-0.5 shrink-0 text-[var(--rf-green-dark)]" />
                    <span>
                        Simulated earnings summary calculated from completed rides and rider tips. Live bank payouts are not enabled in demo mode.
                    </span>
                </div>

                {loading && (
                    <div className="mt-6 space-y-4">
                        <div className="h-44 animate-pulse rounded-3xl bg-[var(--rf-border)]" />
                        <div className="grid gap-4 sm:grid-cols-3">
                            {[1, 2, 3].map((i) => (
                                <div key={i} className="h-28 animate-pulse rounded-3xl bg-[var(--rf-border)]" />
                            ))}
                        </div>
                    </div>
                )}

                {!loading && error && (
                    <section className="mt-6 rounded-3xl border border-red-200 bg-[var(--rf-surface)] p-6 shadow-sm">
                        <div className="flex items-start gap-3">
                            <AlertCircle size={20} className="mt-0.5 shrink-0 text-[var(--rf-danger)]" />
                            <div>
                                <h2 className="font-bold text-[var(--rf-midnight)]">Unable to load earnings</h2>
                                <p className="mt-1 text-sm text-[var(--rf-muted)]">{error}</p>
                            </div>
                        </div>
                        <Button className="mt-4" variant="primary" onClick={refresh}>
                            Try again
                        </Button>
                    </section>
                )}

                {!loading && !error && earnings && (
                    <>
                        {/* Hero Card */}
                        <section className="mt-6 rounded-3xl bg-[var(--rf-midnight)] p-6 text-white shadow-sm sm:p-8">
                            <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
                                <div>
                                    <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-[var(--rf-green)]">
                                        <Wallet size={14} />
                                        Lifetime Earnings
                                    </div>
                                    <p className="mt-4 text-4xl font-extrabold tracking-tight sm:text-5xl">
                                        {formatCurrency(earnings.totalEarnings)}
                                    </p>
                                    <p className="mt-2 text-sm text-white/70">
                                        Across {earnings.totalTrips} completed {earnings.totalTrips === 1 ? "trip" : "trips"}
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-4 sm:gap-6">
                                    <div className="rounded-2xl bg-white/10 px-4 py-3">
                                        <p className="text-xs text-white/70">Trip Fares</p>
                                        <p className="mt-1 text-lg font-bold">{formatCurrency(earnings.totalFares)}</p>
                                    </div>
                                    <div className="rounded-2xl bg-white/10 px-4 py-3">
                                        <p className="text-xs text-white/70">Rider Tips</p>
                                        <p className="mt-1 text-lg font-bold text-[var(--rf-green)]">
                                            {formatCurrency(earnings.totalTips)}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </section>

                        {/* Period Metrics */}
                        <section className="mt-5 grid gap-4 sm:grid-cols-3">
                            <MetricCard
                                icon={<CalendarDays size={18} />}
                                label="Today"
                                value={formatCurrency(earnings.todayEarnings)}
                                sublabel={`${earnings.todayTrips} ${earnings.todayTrips === 1 ? "trip" : "trips"}`}
                            />
                            <MetricCard
                                icon={<TrendingUp size={18} />}
                                label="Last 7 Days"
                                value={formatCurrency(earnings.weekEarnings)}
                                sublabel={`${earnings.weekTrips} ${earnings.weekTrips === 1 ? "trip" : "trips"}`}
                            />
                            <MetricCard
                                icon={<Car size={18} />}
                                label="Average / Trip"
                                value={formatCurrency(earnings.averagePerTrip)}
                                sublabel="Fares + tips combined"
                            />
                        </section>

                        {/* Payment Breakdown */}
                        <section className="mt-6 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-6 shadow-sm">
                            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--rf-muted)]">
                                Payment Method Breakdown
                            </h2>
                            <div className="mt-4 grid gap-3 sm:grid-cols-3">
                                <BreakdownTile
                                    icon={<Smartphone size={18} />}
                                    label="UPI"
                                    value={formatCurrency(earnings.paymentBreakdown.UPI)}
                                />
                                <BreakdownTile
                                    icon={<CreditCard size={18} />}
                                    label="Card"
                                    value={formatCurrency(earnings.paymentBreakdown.CARD)}
                                />
                                <BreakdownTile
                                    icon={<Banknote size={18} />}
                                    label="Cash"
                                    value={formatCurrency(earnings.paymentBreakdown.CASH)}
                                />
                            </div>
                        </section>

                        {/* Recent Completed Trips */}
                        <section className="mt-6">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--rf-muted)]">
                                    Recent Completed Trips
                                </h2>
                                <Link
                                    href="/driver/rides/history"
                                    className="text-xs font-semibold text-[var(--rf-green-dark)] hover:underline"
                                >
                                    View full history
                                </Link>
                            </div>

                            {earnings.recentTrips.length === 0 ? (
                                <div className="mt-4 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-10 text-center shadow-sm">
                                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                                        <Wallet size={26} />
                                    </div>
                                    <h3 className="mt-4 text-lg font-bold text-[var(--rf-midnight)]">
                                        No earnings yet
                                    </h3>
                                    <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--rf-muted)]">
                                        Complete your first ride to see fares, tips, and payment totals here.
                                    </p>
                                    <Link href="/driver" className="mt-5 inline-block">
                                        <Button variant="primary">Go to Driver Dashboard</Button>
                                    </Link>
                                </div>
                            ) : (
                                <div className="mt-4 space-y-3">
                                    {earnings.recentTrips.map((trip) => (
                                        <Link
                                            key={trip.rideId}
                                            href={`/driver/rides/${trip.rideId}`}
                                            className="group flex flex-col gap-3 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm transition hover:border-[var(--rf-green)] sm:flex-row sm:items-center sm:justify-between"
                                        >
                                            <div className="min-w-0 flex-1 space-y-1.5">
                                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                                    <span className="rounded-md bg-[var(--rf-surface-muted)] px-2 py-0.5 font-bold text-[var(--rf-midnight)]">
                                                        {trip.rideType}
                                                    </span>
                                                    <span className="text-[var(--rf-muted)]">
                                                        {trip.paymentMethod} · {formatDate(trip.completedAt)}
                                                    </span>
                                                </div>
                                                <div className="flex items-start gap-2 text-sm">
                                                    <MapPin size={14} className="mt-1 shrink-0 text-[var(--rf-green-dark)]" />
                                                    <p className="truncate font-semibold text-[var(--rf-midnight)]">
                                                        {trip.pickupLabel} → {trip.destinationLabel}
                                                    </p>
                                                </div>
                                                <p className="text-xs text-[var(--rf-muted)]">
                                                    {formatDistanceKm(trip.distanceKm)} km · {trip.durationMinutes} min · Fare {formatCurrency(trip.fare)}
                                                    {trip.tipAmount > 0 ? ` + Tip ${formatCurrency(trip.tipAmount)}` : ""}
                                                </p>
                                            </div>

                                            <div className="flex items-center justify-between gap-3 sm:justify-end">
                                                <p className="text-lg font-extrabold text-[var(--rf-midnight)]">
                                                    {formatCurrency(trip.total)}
                                                </p>
                                                <ChevronRight
                                                    size={18}
                                                    className="text-[var(--rf-muted)] transition group-hover:translate-x-0.5 group-hover:text-[var(--rf-green-dark)]"
                                                />
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </section>
                    </>
                )}
            </div>
        </main>
    );
}

function MetricCard({
    icon,
    label,
    value,
    sublabel,
}: {
    icon: React.ReactNode;
    label: string;
    value: string;
    sublabel: string;
}) {
    return (
        <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--rf-muted)]">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                    {icon}
                </span>
                {label}
            </div>
            <p className="mt-4 text-2xl font-extrabold text-[var(--rf-midnight)]">{value}</p>
            <p className="mt-1 text-xs text-[var(--rf-muted)]">{sublabel}</p>
        </div>
    );
}

function BreakdownTile({
    icon,
    label,
    value,
}: {
    icon: React.ReactNode;
    label: string;
    value: string;
}) {
    return (
        <div className="flex items-center justify-between rounded-2xl bg-[var(--rf-surface-muted)] px-4 py-3.5">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[var(--rf-midnight)]">
                <span className="text-[var(--rf-green-dark)]">{icon}</span>
                {label}
            </div>
            <p className="text-sm font-extrabold text-[var(--rf-midnight)]">{value}</p>
        </div>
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
