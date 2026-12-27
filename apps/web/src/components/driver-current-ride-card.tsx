"use client";

import {
    AlertCircle,
    ArrowRight,
    Car,
    CheckCircle2,
    Clock3,
    Compass,
    Loader2,
    MapPin,
    Navigation,
    PlayCircle,
    Star,
    XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { useDriverLocation } from "@/hooks/use-driver-location";

import { cancelRide, getUserRatingSummary, updateRideStatus, type CancellationReason, type Ride, type RideReceiptData, type RideStatus, type UserRatingSummary } from "@/lib/rides";
import { determineVehicleType } from "@/lib/vehicles";
import { formatDistanceKm } from "@/lib/driver-location";
import { RouteMap } from "@/components/maps-dynamic";
import { RideReceipt } from "@/components/ride-receipt";
import { RideReviewSection } from "@/components/ride-review-section";
import { CancellationDialog } from "@/components/rides/cancellation-dialog";

const STATUS_CONFIG: Record<
    RideStatus,
    {
        label: string;
        icon: typeof Clock3;
        className: string;
    }
> = {
    REQUESTED: {
        label: "Requested",
        icon: Clock3,
        className: "bg-amber-50 text-amber-700",
    },
    SEARCHING_DRIVER: {
        label: "Finding driver",
        icon: Loader2,
        className: "bg-blue-50 text-blue-700",
    },
    DRIVER_ASSIGNED: {
        label: "Driver Assigned",
        icon: Car,
        className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]",
    },
    DRIVER_ARRIVING: {
        label: "Arriving at Pickup",
        icon: Car,
        className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]",
    },
    DRIVER_ARRIVED: {
        label: "Arrived at Pickup",
        icon: MapPin,
        className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]",
    },
    IN_PROGRESS: {
        label: "Trip in Progress",
        icon: PlayCircle,
        className: "bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]",
    },
    COMPLETED: {
        label: "Completed",
        icon: CheckCircle2,
        className: "bg-gray-100 text-gray-700",
    },
    CANCELLED: {
        label: "Cancelled",
        icon: XCircle,
        className: "bg-red-50 text-red-700",
    },
};

type DriverCurrentRideCardProps = {
    ride: Ride;
    onUpdate?: (updatedRide: Ride) => void;
    onCompleted?: () => void;
};

export function DriverCurrentRideCard({
    ride,
    onUpdate,
    onCompleted,
}: DriverCurrentRideCardProps) {
    const router = useRouter();
    const [updating, setUpdating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [showCompletionModal, setShowCompletionModal] = useState(false);
    const [showCancelDialog, setShowCancelDialog] = useState(false);
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [completedSummary, setCompletedSummary] = useState<Ride | null>(null);
    const [completedReceipt, setCompletedReceipt] = useState<RideReceiptData | null>(null);
    const [otpInput, setOtpInput] = useState("");

    const isTrackingActive =
        ride.status === "DRIVER_ASSIGNED" ||
        ride.status === "DRIVER_ARRIVING" ||
        ride.status === "DRIVER_ARRIVED" ||
        ride.status === "IN_PROGRESS";

    const {
        isTracking,
        permissionState,
        error: gpsError,
    } = useDriverLocation({ enabled: isTrackingActive });


    const [riderRating, setRiderRating] = useState<UserRatingSummary | null>(null);

    useEffect(() => {
        const targetId = ride.riderId || ride.rider?.id;
        if (targetId) {
            getUserRatingSummary(targetId)
                .then(setRiderRating)
                .catch(() => setRiderRating(null));
        }
    }, [ride.riderId, ride.rider?.id]);

    const vehicleTier = ride.driver?.vehicle
        ? determineVehicleType(ride.driver.vehicle.make, ride.driver.vehicle.model)
        : ride.rideType;

    const navigateTarget =
        ride.status === "IN_PROGRESS"
            ? ride.destinationLocation.label
            : ride.pickupLocation.label;

    const navigateUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        navigateTarget,
    )}`;

    async function handleStatusTransition(nextStatus: RideStatus, otp?: string) {
        if (updating) return;

        try {
            setUpdating(true);
            setError(null);

            const updated = await updateRideStatus(ride.id, nextStatus, otp);

            if (nextStatus === "DRIVER_ARRIVING") {
                setFeedback("Rider has been notified that you are on the way.");
                onUpdate?.(updated);
            } else if (nextStatus === "DRIVER_ARRIVED") {
                setFeedback("Rider has been notified of your arrival!");
                onUpdate?.(updated);
            } else if (nextStatus === "IN_PROGRESS") {
                setFeedback("Ride started. Have a safe trip!");
                onUpdate?.(updated);
            } else if (nextStatus === "COMPLETED") {
                onCompleted?.();
                router.push(`/driver/rides/${ride.id}`);
                return;
            } else if (nextStatus === "CANCELLED") {
                setFeedback("Ride cancelled.");
                onCompleted?.();
            }
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to update ride status.",
            );
        } finally {
            setUpdating(false);
            setShowCompletionModal(false);
        }
    }

    async function handleDriverCancel(reason: CancellationReason, note?: string) {
        if (updating) return;

        try {
            setUpdating(true);
            setCancelError(null);
            setError(null);

            await cancelRide(ride.id, reason, note);
            setShowCancelDialog(false);
            setFeedback("Ride cancelled.");
            onCompleted?.();
        } catch (err) {
            setCancelError(
                err instanceof Error ? err.message : "Unable to cancel this ride.",
            );
        } finally {
            setUpdating(false);
        }
    }

    if (completedSummary) {
        return (
            <div className="space-y-4">
                <div className="rounded-2xl bg-[var(--rf-green)]/15 p-4 border border-[var(--rf-green)] text-center">
                    <p className="text-sm font-bold text-[var(--rf-midnight)]">
                        You&apos;re now available for new rides.
                    </p>
                </div>
                <RideReceipt
                    rideId={completedReceipt?.rideId ?? completedSummary.id}
                    rideType={completedReceipt?.rideType ?? completedSummary.rideType}
                    pickupLocation={completedReceipt?.pickupLocation ?? completedSummary.pickupLocation}
                    destinationLocation={completedReceipt?.destinationLocation ?? completedSummary.destinationLocation}
                    distanceKm={completedReceipt?.distanceKm ?? completedSummary.estimatedDistanceKm}
                    durationMinutes={completedReceipt?.durationMinutes ?? completedSummary.estimatedDurationMinutes}
                    fare={completedReceipt?.fare ?? completedSummary.estimatedFare}
                    paymentMethod={completedReceipt?.paymentMethod ?? completedSummary.paymentMethod}
                    completedAt={completedReceipt?.completedAt ?? completedSummary.completedAt ?? completedSummary.updatedAt}
                    actions={
                        <button
                            type="button"
                            onClick={() => {
                                setCompletedSummary(null);
                                setCompletedReceipt(null);
                                onCompleted?.();
                            }}
                            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--rf-green)] px-5 text-sm font-bold text-[var(--rf-midnight)] transition hover:bg-[var(--rf-green-dark)]"
                        >
                            Done & Return to Dashboard
                        </button>
                    }
                />
                <RideReviewSection
                    rideId={completedSummary.id}
                    targetRole="RIDER"
                />
            </div>
        );
    }

    return (
        <div className="rounded-3xl border-2 border-[var(--rf-green)] bg-[var(--rf-surface)] p-6 shadow-md sm:p-8">

            {/* Header: Rider Name & Status Badge */}
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <span className="rounded-md bg-[var(--rf-green)]/10 px-2 py-0.5 text-xs font-bold text-[var(--rf-green-dark)]">
                            {vehicleTier} Tier
                        </span>
                        <span className="text-xs text-[var(--rf-muted)]">Active Ride</span>
                    </div>

                    <div className="mt-1 flex items-center gap-2">
                        <h2 className="text-xl font-bold text-[var(--rf-midnight)]">
                            {ride.rider?.name ?? "Rider"}
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700 border border-amber-200">
                            <Star size={12} className="fill-amber-400 text-amber-500" />
                            {riderRating?.averageRating
                                ? `${riderRating.averageRating} (${riderRating.totalRatings})`
                                : "New Rider"}
                        </span>
                    </div>
                </div>

                <StatusBadge status={ride.status} />
            </div>

            {/* Feedback & Error banners */}
            {feedback && (
                <div className="mt-4 flex items-center justify-between rounded-2xl bg-[var(--rf-green)]/10 p-3.5 text-xs font-bold text-[var(--rf-green-dark)]">
                    <span>{feedback}</span>
                    <button
                        type="button"
                        onClick={() => setFeedback(null)}
                        className="underline"
                    >
                        Dismiss
                    </button>
                </div>
            )}

            {error && (
                <div role="alert" className="mt-4 flex items-center gap-2 rounded-2xl bg-red-50 p-3.5 text-xs font-bold text-red-700">
                    <AlertCircle size={15} className="shrink-0 text-red-600" />
                    <span>{error}</span>
                </div>
            )}

            {/* Live GPS Broadcast Indicator Banner */}
            {isTrackingActive && (
                <div className="mt-4 flex items-center justify-between rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface-muted)] p-3.5 text-xs">
                    <div className="flex items-center gap-2.5">
                        <Navigation size={14} className="text-[var(--rf-green-dark)] shrink-0 animate-pulse" />
                        <div>
                            <p className="font-bold text-[var(--rf-midnight)]">Live GPS Broadcast</p>
                            <p className="text-[var(--rf-muted)] text-[11px]">
                                {isTracking
                                    ? "Broadcasting location to rider in real-time"
                                    : permissionState === "denied"
                                    ? "Permission denied — grant location access in browser"
                                    : "Acquiring GPS signal..."}
                            </p>
                        </div>
                    </div>

                    {isTracking ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 border border-emerald-200">
                            <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                            </span>
                            Broadcasting
                        </span>
                    ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 border border-amber-200">
                            Connecting...
                        </span>
                    )}
                </div>
            )}

            {isTrackingActive && gpsError && (
                <div className="mt-2 rounded-xl bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
                    {gpsError}
                </div>
            )}

            {/* Interactive Route Map */}
            <div className="mt-5 h-48 w-full overflow-hidden rounded-2xl border border-[var(--rf-border)] shadow-inner">
                <RouteMap
                    pickup={ride.pickupLocation}
                    destination={ride.destinationLocation}
                />
            </div>

            {/* Route Summary */}
            <div className="mt-5 space-y-3 rounded-2xl bg-[var(--rf-surface-muted)] p-4">
                <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                        <MapPin size={14} />
                    </div>
                    <div>
                        <p className="text-xs text-[var(--rf-muted)]">Pickup</p>
                        <p className="text-sm font-semibold text-[var(--rf-midnight)]">
                            {ride.pickupLocation.label}
                        </p>
                    </div>
                </div>

                <div className="ml-3.5 h-3 border-l border-dashed border-[var(--rf-border)]" />

                <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--rf-midnight)] text-white">
                        <MapPin size={14} />
                    </div>
                    <div>
                        <p className="text-xs text-[var(--rf-muted)]">Destination</p>
                        <p className="text-sm font-semibold text-[var(--rf-midnight)]">
                            {ride.destinationLocation.label}
                        </p>
                    </div>
                </div>
            </div>

            {/* Trip Specs Metrics */}
            <div className="mt-5 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-[var(--rf-surface-muted)] p-3">
                    <p className="text-xs text-[var(--rf-muted)]">Distance</p>
                    <p className="mt-1 text-sm font-bold text-[var(--rf-midnight)]">
                        {formatDistanceKm(ride.estimatedDistanceKm)} km
                    </p>
                </div>

                <div className="rounded-2xl bg-[var(--rf-surface-muted)] p-3">
                    <p className="text-xs text-[var(--rf-muted)]">ETA</p>
                    <p className="mt-1 text-sm font-bold text-[var(--rf-midnight)]">
                        ~{ride.estimatedDurationMinutes} min
                    </p>
                </div>

                <div className="rounded-2xl bg-[var(--rf-surface-muted)] p-3">
                    <p className="text-xs text-[var(--rf-muted)]">Fare</p>
                    <p className="mt-1 text-sm font-bold text-[var(--rf-midnight)]">
                        ₹{ride.estimatedFare}
                    </p>
                </div>
            </div>

            {/* Payment Method */}
            <div className="mt-4 flex items-center justify-between rounded-xl border border-[var(--rf-border)] px-4 py-3 text-xs">
                <span className="text-[var(--rf-muted)]">Payment Method:</span>
                <span className="font-bold text-[var(--rf-midnight)]">
                    {ride.paymentMethod ?? "UPI"}
                </span>
            </div>

            {/* Operational Action Controls */}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-[var(--rf-border)] pt-5">

                {/* Primary State Action */}
                {ride.status === "DRIVER_ASSIGNED" && (
                    <button
                        type="button"
                        disabled={updating}
                        onClick={() => void handleStatusTransition("DRIVER_ARRIVING")}
                        className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--rf-green)] px-5 text-sm font-bold text-[var(--rf-midnight)] transition hover:bg-[var(--rf-green-dark)] disabled:opacity-60"
                    >
                        {updating ? (
                            <>
                                <Loader2 size={16} className="animate-spin" />
                                Notifying rider…
                            </>
                        ) : (
                            <>
                                I&apos;m Arriving
                                <ArrowRight size={16} />
                            </>
                        )}
                    </button>
                )}

                {ride.status === "DRIVER_ARRIVING" && (
                    <button
                        type="button"
                        disabled={updating}
                        onClick={() => void handleStatusTransition("DRIVER_ARRIVED")}
                        className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--rf-green)] px-5 text-sm font-bold text-[var(--rf-midnight)] transition hover:bg-[var(--rf-green-dark)] disabled:opacity-60"
                    >
                        {updating ? (
                            <>
                                <Loader2 size={16} className="animate-spin" />
                                Notifying rider…
                            </>
                        ) : (
                            <>
                                <MapPin size={17} />
                                I&apos;ve Arrived
                            </>
                        )}
                    </button>
                )}

                {ride.status === "DRIVER_ARRIVED" && (
                    <div className="flex flex-1 flex-col gap-2 rounded-2xl border-2 border-[var(--rf-green)]/40 bg-[var(--rf-green)]/5 p-3 sm:flex-row sm:items-center">
                        <div className="flex-1">
                            <p className="text-xs font-bold text-[var(--rf-midnight)]">
                                Rider Pickup PIN
                            </p>
                            <p className="text-[11px] text-[var(--rf-muted)]">
                                Ask rider for their 4-digit PIN to start
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={4}
                                value={otpInput}
                                onChange={(e) => {
                                    const val = e.target.value.replace(/\D/g, "").slice(0, 4);
                                    setOtpInput(val);
                                    setError(null);
                                }}
                                placeholder="4-digit PIN"
                                aria-label="Rider 4-digit Pickup PIN"
                                className="w-28 rounded-xl border border-[var(--rf-border)] bg-white px-3 py-2 text-center text-base font-bold tracking-widest text-[var(--rf-midnight)] focus:border-[var(--rf-green)] focus:outline-none"
                            />
                            <button
                                type="button"
                                disabled={updating || otpInput.trim().length !== 4}
                                onClick={() => void handleStatusTransition("IN_PROGRESS", otpInput.trim())}
                                className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--rf-green)] px-4 text-xs font-bold text-[var(--rf-midnight)] transition hover:bg-[var(--rf-green-dark)] disabled:opacity-50"
                            >
                                {updating ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin" />
                                        Verifying…
                                    </>
                                ) : (
                                    <>
                                        <PlayCircle size={15} />
                                        Start Ride
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                )}

                {ride.status === "IN_PROGRESS" && (
                    <button
                        type="button"
                        disabled={updating}
                        onClick={() => setShowCompletionModal(true)}
                        className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--rf-green)] px-5 text-sm font-bold text-[var(--rf-midnight)] transition hover:bg-[var(--rf-green-dark)] disabled:opacity-60"
                    >
                        <CheckCircle2 size={17} />
                        Complete Ride
                    </button>
                )}

                {/* External Navigation CTA */}
                <a
                    href={navigateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface-muted)] px-5 text-sm font-semibold text-[var(--rf-midnight)] transition hover:bg-gray-100"
                >
                    <Compass size={16} />
                    Navigate
                </a>

                {/* Cancel Ride Action */}
                {(ride.status === "DRIVER_ASSIGNED" || ride.status === "DRIVER_ARRIVING" || ride.status === "DRIVER_ARRIVED") && (
                    <button
                        type="button"
                        disabled={updating}
                        onClick={() => {
                            setCancelError(null);
                            setShowCancelDialog(true);
                        }}
                        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 text-sm font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-60"
                    >
                        {updating ? (
                            <Loader2 size={16} className="animate-spin" />
                        ) : (
                            <XCircle size={16} />
                        )}
                        Cancel Ride
                    </button>
                )}
            </div>

            <CancellationDialog
                isOpen={showCancelDialog}
                onClose={() => {
                    if (!updating) {
                        setShowCancelDialog(false);
                        setCancelError(null);
                    }
                }}
                onConfirm={handleDriverCancel}
                isCancelling={updating}
                error={cancelError}
                role="DRIVER"
            />

            {/* Confirmation Modal for Ride Completion */}
            {showCompletionModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl sm:p-8">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--rf-green)]/10 text-[var(--rf-green-dark)]">
                            <CheckCircle2 size={24} />
                        </div>

                        <h3 className="mt-4 text-xl font-bold text-[var(--rf-midnight)]">
                            Complete this ride?
                        </h3>

                        <p className="mt-2 text-sm text-[var(--rf-muted)]">
                            This will mark the trip as completed and make you available for another ride.
                        </p>

                        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-end">
                            <button
                                type="button"
                                disabled={updating}
                                onClick={() => setShowCompletionModal(false)}
                                className="rounded-2xl border border-[var(--rf-border)] px-5 py-3 text-sm font-semibold text-[var(--rf-midnight)] transition hover:bg-gray-50"
                            >
                                Cancel
                            </button>

                            <button
                                type="button"
                                disabled={updating}
                                onClick={() => void handleStatusTransition("COMPLETED")}
                                className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--rf-green)] px-5 py-3 text-sm font-bold text-[var(--rf-midnight)] transition hover:bg-[var(--rf-green-dark)] disabled:opacity-60"
                            >
                                {updating ? (
                                    <>
                                        <Loader2 size={16} className="animate-spin" />
                                        Completing…
                                    </>
                                ) : (
                                    "Complete Ride"
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function StatusBadge({ status }: { status: RideStatus }) {
    const config = STATUS_CONFIG[status] || STATUS_CONFIG.REQUESTED;
    const Icon = config.icon;

    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${config.className}`}>
            <Icon size={14} />
            {config.label}
        </span>
    );
}
