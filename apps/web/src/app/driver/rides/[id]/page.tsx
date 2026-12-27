"use client";

import {
    AlertCircle,
    ArrowLeft,
    Car,
    CheckCircle2,
    Clock3,
    Loader2,
    MapPin,
    Navigation,
    PlayCircle,
    Star,
    XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useDriverLocation } from "@/hooks/use-driver-location";

import {
    cancelRide as cancelRideRequest,
    getRide,
    getRideReceipt,
    getUserRatingSummary,
    type CancellationReason,
    type Ride,
    type RideReceiptData,
    type RideStatus,
    type UserRatingSummary,
    updateRideStatus,
} from "@/lib/rides";
import { subscribeToRideUpdates } from "@/lib/ride-realtime";
import { formatDistanceKm } from "@/lib/driver-location";
import { Button } from "@/components/ui/button";
import { RideReceipt } from "@/components/ride-receipt";
import { RideReviewSection } from "@/components/ride-review-section";
import { CancellationDialog } from "@/components/rides/cancellation-dialog";

const ACTIONS: Partial<Record<RideStatus, {
    next: RideStatus;
    label: string;
    loadingLabel: string;
    icon: typeof Car;
}>> = {
    DRIVER_ASSIGNED: {
        next: "DRIVER_ARRIVING",
        label: "On my way",
        loadingLabel: "Updating status...",
        icon: Car,
    },
    DRIVER_ARRIVING: {
        next: "DRIVER_ARRIVED",
        label: "I've arrived",
        loadingLabel: "Updating arrival...",
        icon: MapPin,
    },
    DRIVER_ARRIVED: {
        next: "IN_PROGRESS",
        label: "Start ride",
        loadingLabel: "Starting ride...",
        icon: PlayCircle,
    },
    IN_PROGRESS: {
        next: "COMPLETED",
        label: "Complete ride",
        loadingLabel: "Completing ride...",
        icon: CheckCircle2,
    },
};

import { getRidePayment, type Payment } from "@/lib/payments";

export default function DriverRideDetailsPage() {
    const params = useParams<{ id: string }>();
    const rideId = params.id;

    const [ride, setRide] = useState<Ride | null>(null);
    const [receipt, setReceipt] = useState<RideReceiptData | null>(null);
    const [payment, setPayment] = useState<Payment | null>(null);
    const [riderRating, setRiderRating] = useState<UserRatingSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [updating, setUpdating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showCancelDialog, setShowCancelDialog] = useState(false);
    const [cancelError, setCancelError] = useState<string | null>(null);

    const isTrackingActive =
        ride?.status === "DRIVER_ASSIGNED" ||
        ride?.status === "DRIVER_ARRIVING" ||
        ride?.status === "DRIVER_ARRIVED" ||
        ride?.status === "IN_PROGRESS";

    const {
        isTracking,
        permissionState,
        error: gpsError,
    } = useDriverLocation({ enabled: isTrackingActive });

    useEffect(() => {
        const targetId = ride?.riderId || ride?.rider?.id;
        if (targetId) {
            getUserRatingSummary(targetId)
                .then(setRiderRating)
                .catch(() => setRiderRating(null));
        }
    }, [ride?.riderId, ride?.rider?.id]);

    async function loadPayment(id: string) {
        try {
            const p = await getRidePayment(id);
            setPayment(p);
        } catch {
            // Payment not yet created or error
        }
    }

    async function loadRide(showLoading = true) {
        try {
            if (showLoading) {
                setLoading(true);
            }
            setError(null);
            const data = await getRide(rideId);
            setRide(data);
            if (data.status === "COMPLETED") {
                void loadPayment(rideId);
                try {
                    const receiptData = await getRideReceipt(rideId);
                    setReceipt(receiptData);
                } catch {
                    // Fallback to ride object
                }
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to load this ride.");
        } finally {
            if (showLoading) {
                setLoading(false);
            }
        }
    }

    useEffect(() => {
        if (!rideId) {
            return;
        }

        let active = true;

        getRide(rideId)
            .then(async (data) => {
                if (!active) return;
                setRide(data);
                setError(null);
                if (data.status === "COMPLETED") {
                    getRidePayment(rideId)
                        .then((p) => {
                            if (active) setPayment(p);
                        })
                        .catch(() => {});
                    try {
                        const receiptData = await getRideReceipt(rideId);
                        if (active) setReceipt(receiptData);
                    } catch {
                        // Fallback to ride object
                    }
                }
            })
            .catch((err) => {
                if (!active) return;
                setError(err instanceof Error ? err.message : "Unable to load this ride.");
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [rideId]);

    useEffect(() => subscribeToRideUpdates((event) => {
        if (event.rideId === rideId) {
            setRide(event.ride);
            setError(null);
            if (event.status === "COMPLETED") {
                void loadPayment(rideId);
                void getRideReceipt(rideId).then(setReceipt).catch(() => {});
            }
        }
    }), [rideId]);

    async function advanceRide() {
        const action = ride ? ACTIONS[ride.status] : undefined;
        if (!ride || !action || updating) {
            return;
        }

        try {
            setUpdating(true);
            setError(null);
            setRide(await updateRideStatus(ride.id, action.next));
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to update this ride.");
        } finally {
            setUpdating(false);
        }
    }

    async function handleConfirmCancel(reason: CancellationReason, note?: string) {
        if (!ride || !canDriverCancel(ride.status) || updating) {
            return;
        }

        try {
            setUpdating(true);
            setCancelError(null);
            setError(null);
            setRide(await cancelRideRequest(ride.id, reason, note));
            setShowCancelDialog(false);
        } catch (err) {
            setCancelError(err instanceof Error ? err.message : "Unable to cancel this ride.");
        } finally {
            setUpdating(false);
        }
    }

    if (loading) {
        return <LoadingState />;
    }

    if (error && !ride) {
        return (
            <main className="min-h-full bg-[var(--rf-surface-muted)]">
                <div className="mx-auto max-w-3xl px-4 py-8 pb-28 sm:px-6 lg:py-10 lg:pb-10">
                    <BackLink />
                    <section className="mt-6 rounded-3xl border border-red-200 bg-[var(--rf-surface)] p-6 shadow-sm">
                        <AlertCircle size={22} className="text-[var(--rf-danger)]" />
                        <h1 className="mt-4 font-bold text-[var(--rf-midnight)]">Unable to load ride</h1>
                        <p className="mt-2 text-sm text-[var(--rf-muted)]">{error}</p>
                        <Button className="mt-5" variant="primary" onClick={() => void loadRide()}>Try again</Button>
                    </section>
                </div>
            </main>
        );
    }

    if (!ride) {
        return null;
    }

    const action = ACTIONS[ride.status];
    const ActionIcon = action?.icon;

    if (ride.status === "COMPLETED") {
        return (
            <main className="min-h-full bg-[var(--rf-surface-muted)]">
                <div className="mx-auto max-w-3xl px-4 py-8 pb-28 sm:px-6 lg:py-10 lg:pb-10">
                    <BackLink />
                    <div className="mt-6 space-y-6">
                        <RideReceipt
                            rideId={receipt?.rideId ?? ride.id}
                            rideType={receipt?.rideType ?? ride.rideType}
                            pickupLocation={receipt?.pickupLocation ?? ride.pickupLocation}
                            destinationLocation={receipt?.destinationLocation ?? ride.destinationLocation}
                            distanceKm={receipt?.distanceKm ?? ride.estimatedDistanceKm}
                            durationMinutes={receipt?.durationMinutes ?? ride.estimatedDurationMinutes}
                            fare={receipt?.fare ?? ride.estimatedFare}
                            paymentMethod={receipt?.paymentMethod ?? ride.paymentMethod}
                            payment={payment}
                            completedAt={receipt?.completedAt ?? ride.completedAt ?? ride.updatedAt}
                            actions={
                                <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                                    <Link
                                        href="/driver/rides"
                                        className="flex min-h-11 items-center justify-center rounded-2xl bg-[var(--rf-green)] px-5 text-sm font-bold text-[var(--rf-midnight)] transition hover:bg-[var(--rf-green-dark)]"
                                    >
                                        Back to Ride History
                                    </Link>
                                </div>
                            }
                        />

                        {payment?.status === "SUCCEEDED" ? (
                            <RideReviewSection
                                rideId={ride.id}
                                targetRole="RIDER"
                            />
                        ) : (
                            <div className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-6 text-center shadow-sm">
                                <p className="text-sm font-semibold text-[var(--rf-muted)]">
                                    Awaiting payment completion before review can be submitted.
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </main>
        );
    }

    return (
        <main className="min-h-full bg-[var(--rf-surface-muted)]">
            <div className="mx-auto max-w-3xl px-4 py-8 pb-28 sm:px-6 lg:py-10 lg:pb-10">
                <BackLink />
                <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-[var(--rf-green-dark)]">Driver ride</p>
                        <h1 className="mt-2 text-2xl font-bold text-[var(--rf-midnight)]">Manage your trip</h1>
                    </div>
                    <StatusBadge status={ride.status} />
                </div>

                {error && (
                    <div role="alert" className="mt-5 flex gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                        <AlertCircle size={18} className="mt-0.5 shrink-0 text-[var(--rf-danger)]" />
                        {error}
                    </div>
                )}

                {isTrackingActive && (
                    <div className="mt-5 rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-4 shadow-sm">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                                    <Navigation size={16} />
                                </div>
                                <div>
                                    <p className="text-xs font-bold text-[var(--rf-midnight)]">
                                        Live GPS Broadcast
                                    </p>
                                    <p className="text-xs text-[var(--rf-muted)]">
                                        {isTracking
                                            ? "Broadcasting your live location to your rider"
                                            : "Starting GPS location broadcast..."}
                                    </p>
                                </div>
                            </div>

                            {isTracking ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-200">
                                    <span className="relative flex h-2 w-2">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                                    </span>
                                    Broadcasting GPS
                                </span>
                            ) : permissionState === "denied" ? (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-700 border border-red-200">
                                    Permission Denied
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 border border-amber-200">
                                    Connecting GPS...
                                </span>
                            )}
                        </div>

                        {gpsError && (
                            <p className="mt-2 text-xs text-red-700 bg-red-50 p-2.5 rounded-xl border border-red-200">
                                {gpsError}
                            </p>
                        )}
                    </div>
                )}

                <section className="mt-6 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-6 shadow-sm sm:p-8">
                    <p className="text-xs font-bold uppercase tracking-wider text-[var(--rf-muted)]">Rider</p>
                    <div className="mt-1 flex items-center gap-2">
                        <h2 className="text-xl font-bold text-[var(--rf-midnight)]">{ride.rider?.name ?? "Rider"}</h2>
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700 border border-amber-200">
                            <Star size={12} className="fill-amber-400 text-amber-500" />
                            {riderRating?.averageRating
                                ? `${riderRating.averageRating} (${riderRating.totalRatings})`
                                : "New Rider"}
                        </span>
                    </div>
                    <div className="mt-7 space-y-4">
                        <Location label="Pickup" value={ride.pickupLocation.label} first />
                        <div className="ml-4 h-6 border-l border-dashed border-[var(--rf-border)]" />
                        <Location label="Destination" value={ride.destinationLocation.label} />
                    </div>
                    <div className="mt-7 grid gap-4 border-t border-[var(--rf-border)] pt-6 sm:grid-cols-3">
                        <Info label="Ride type" value={ride.rideType} />
                        <Info label="Estimated fare" value={`₹${ride.estimatedFare}`} />
                        <Info label="Distance" value={`${formatDistanceKm(ride.estimatedDistanceKm)} km`} />
                    </div>
                </section>

                <section className="mt-5 rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-6 shadow-sm sm:p-8">
                    {action && ActionIcon ? (
                        <>
                            <h2 className="font-bold text-[var(--rf-midnight)]">Next step</h2>
                            <p className="mt-1 text-sm text-[var(--rf-muted)]">Update the rider as you progress through this trip.</p>
                            <Button className="mt-5" variant="primary" disabled={updating} onClick={() => void advanceRide()}>
                                {updating ? <><Loader2 size={16} className="animate-spin" />{action.loadingLabel}</> : <><ActionIcon size={16} />{action.label}</>}
                            </Button>

                            {canDriverCancel(ride.status) && (
                                <div className="mt-6 border-t border-[var(--rf-border)] pt-5">
                                    <p className="text-sm text-[var(--rf-muted)]">
                                        Need to cancel before the trip starts?
                                    </p>
                                    <Button
                                        className="mt-3"
                                        variant="danger"
                                        disabled={updating}
                                        onClick={() => {
                                            setCancelError(null);
                                            setShowCancelDialog(true);
                                        }}
                                    >
                                        {updating ? <><Loader2 size={16} className="animate-spin" />Cancelling ride...</> : <><XCircle size={16} />Cancel ride</>}
                                    </Button>
                                </div>
                            )}
                        </>
                    ) : (
                        <RideSummary status={ride.status} />
                    )}
                </section>
            </div>

            <CancellationDialog
                isOpen={showCancelDialog}
                onClose={() => {
                    if (!updating) {
                        setShowCancelDialog(false);
                        setCancelError(null);
                    }
                }}
                onConfirm={handleConfirmCancel}
                isCancelling={updating}
                error={cancelError}
                role="DRIVER"
            />
        </main>
    );
}

function BackLink() {
    return <Link href="/driver/rides" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--rf-muted)] hover:text-[var(--rf-green-dark)]"><ArrowLeft size={16} />My rides</Link>;
}

function LoadingState() {
    return <main className="min-h-full bg-[var(--rf-surface-muted)]"><div className="mx-auto max-w-3xl px-4 py-8 pb-28 sm:px-6 lg:py-10 lg:pb-10"><div className="space-y-5"><div className="h-5 w-32 animate-pulse rounded bg-[var(--rf-border)]" /><div className="h-10 w-56 animate-pulse rounded bg-[var(--rf-border)]" /><div className="h-80 animate-pulse rounded-3xl bg-[var(--rf-border)]" /></div></div></main>;
}

function Location({ label, value, first = false }: { label: string; value: string; first?: boolean }) {
    return <div className="flex items-start gap-3"><div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${first ? "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]" : "bg-[var(--rf-midnight)]/5 text-[var(--rf-midnight)]"}`}><MapPin size={16} /></div><div><p className="text-xs font-semibold text-[var(--rf-muted)]">{label}</p><p className="mt-1 text-sm font-semibold text-[var(--rf-midnight)]">{value}</p></div></div>;
}

function Info({ label, value }: { label: string; value: string }) {
    return <div className="rounded-2xl bg-[var(--rf-surface-muted)] p-4"><p className="text-xs font-semibold text-[var(--rf-muted)]">{label}</p><p className="mt-1 text-sm font-bold text-[var(--rf-midnight)]">{value}</p></div>;
}

function RideSummary({ status }: { status: RideStatus }) {
    const completed = status === "COMPLETED";
    return <div className="flex items-start gap-3"><div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${completed ? "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]" : "bg-red-50 text-[var(--rf-danger)]"}`}>{completed ? <CheckCircle2 size={21} /> : <XCircle size={21} />}</div><div><h2 className="font-bold text-[var(--rf-midnight)]">{completed ? "Ride completed" : "Ride cancelled"}</h2><p className="mt-1 text-sm text-[var(--rf-muted)]">{completed ? "This trip is complete. Your availability has been restored." : "This ride is no longer active."}</p></div></div>;
}

function canDriverCancel(status: RideStatus) {
    return status === "DRIVER_ASSIGNED" ||
        status === "DRIVER_ARRIVING" ||
        status === "DRIVER_ARRIVED";
}

function StatusBadge({ status }: { status: RideStatus }) {
    const config = STATUS_CONFIG[status];
    const Icon = config.icon;
    return <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${config.className}`}><Icon size={14} />{config.label}</span>;
}

const STATUS_CONFIG: Record<RideStatus, { label: string; icon: typeof Clock3; className: string }> = {
    REQUESTED: { label: "Requested", icon: Clock3, className: "bg-amber-50 text-amber-700" },
    SEARCHING_DRIVER: { label: "Finding driver", icon: Loader2, className: "bg-blue-50 text-blue-700" },
    DRIVER_ASSIGNED: { label: "Assigned", icon: Car, className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]" },
    DRIVER_ARRIVING: { label: "Arriving", icon: Car, className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]" },
    DRIVER_ARRIVED: { label: "Arrived", icon: MapPin, className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]" },
    IN_PROGRESS: { label: "In progress", icon: PlayCircle, className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]" },
    COMPLETED: { label: "Completed", icon: CheckCircle2, className: "bg-gray-100 text-gray-700" },
    CANCELLED: { label: "Cancelled", icon: XCircle, className: "bg-red-50 text-red-700" },
};
