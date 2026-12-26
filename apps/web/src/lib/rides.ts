import { api } from "./api";

export type RideStatus =
    | "REQUESTED"
    | "SEARCHING_DRIVER"
    | "DRIVER_ASSIGNED"
    | "DRIVER_ARRIVING"
    | "DRIVER_ARRIVED"
    | "IN_PROGRESS"
    | "COMPLETED"
    | "CANCELLED";

export type RideType =
    | "GO"
    | "PLUS"
    | "XL";

export type PaymentMethod =
    | "UPI"
    | "CARD"
    | "CASH";

export type RideLocation = {
    id: string;
    label: string;
    latitude: string;
    longitude: string;
};

export type RideVehicle = {
    make: string;
    model: string;
    year: number;
    plateNumber: string;
};

export type RideDriver = {
    id: string;
    status: string;
    user: {
        id: string;
        name: string;
    };
    vehicle: RideVehicle | null;
};

export type RideRider = {
    id: string;
    name: string;
    email: string;
};

export type Ride = {
    id: string;
    riderId: string;
    driverId: string | null;

    pickupLocationId: string;
    destinationLocationId: string;

    rideType: RideType;
    status: RideStatus;

    estimatedFare: string;
    estimatedDistanceKm: string;
    estimatedDurationMinutes: number;

    paymentMethod:
    | PaymentMethod
    | null;

    pickupLocation: RideLocation;
    destinationLocation: RideLocation;

    rider?: RideRider;
    driver: RideDriver | null;

    createdAt: string;
    updatedAt: string;
    completedAt?: string | null;
    cancelledAt?: string | null;
    cancellationReason?: string | null;
    cancellationNote?: string | null;
    cancelledById?: string | null;
    pickupOtp?: string | null;
    refund?: {
        id: string;
        amount: number;
        currency: string;
        status: "PENDING" | "PROCESSING" | "SUCCEEDED" | "FAILED";
        reason?: string | null;
        failureReason?: string | null;
        createdAt: string;
        updatedAt: string;
        completedAt?: string | null;
    } | null;
};

/**
 * Represents the server's response to a quote request.
 *
 * All fare/distance/duration values are server-computed — the client
 * MUST NOT modify or re-calculate these before confirming the ride.
 */
export type RideQuote = {
    rideType: RideType;
    estimatedFare: number;
    estimatedDistanceKm: number;
    estimatedDurationMinutes: number;
    currency: "INR";
    pickupLocation: RideLocation;
    destinationLocation: RideLocation;
    /** Google-encoded polyline for route visualization. Present when the
     *  server routing provider returns it; may be absent in test/fallback. */
    encodedPolyline?: string;
};


/**
 * Payload for POST /rides/quote.
 * Does NOT include fare, distance, or duration — the server calculates those.
 */
export type CreateRideQuotePayload = {
    pickupLocationId: string;
    destinationLocationId: string;
    rideType: RideType;
};

/**
 * Payload for POST /rides.
 * Does NOT include fare, distance, or duration — the server always recalculates
 * them server-side regardless of what the client sends.
 */
export type CreateRidePayload = {
    pickupLocationId: string;
    destinationLocationId: string;
    rideType: RideType;
    paymentMethod?: PaymentMethod;
};

/**
 * Requests a server-side fare quote without creating a Ride record.
 * Always use this result to display fare information — never calculate fares
 * in React.
 */
export async function createRideQuote(
    payload: CreateRideQuotePayload,
): Promise<RideQuote> {
    return api<RideQuote>("/rides/quote", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function createRide(
    payload: CreateRidePayload,
) {
    return api<Ride>("/rides", {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function getMyRides() {
    return api<Ride[]>("/rides/me");
}

export async function getDriverRides() {
    return api<Ride[]>("/rides/driver");
}

export async function getRide(
    rideId: string,
) {
    return api<Ride>(
        `/rides/${rideId}`,
    );
}

export async function updateRideStatus(
    rideId: string,
    status: RideStatus,
    otp?: string,
) {
    return api<Ride>(
        `/rides/${rideId}/status`,
        {
            method: "PATCH",
            body: JSON.stringify({
                status,
                ...(otp ? { otp } : {}),
            }),
        },
    );
}

export type CancellationReason =
    | "DRIVER_TAKING_TOO_LONG"
    | "CHANGE_OF_PLANS"
    | "WRONG_PICKUP_LOCATION"
    | "FOUND_ALTERNATIVE"
    | "PRICE_TOO_HIGH"
    | "ACCIDENTAL_REQUEST"
    | "DRIVER_UNAVAILABLE"
    | "OTHER";

export async function cancelRide(
    rideId: string,
    reason?: CancellationReason | string,
    note?: string,
) {
    const body: Record<string, string> = {};
    if (reason) {
        body.reason = reason;
    }
    const trimmedNote = note?.trim();
    if (trimmedNote) {
        body.note = trimmedNote;
    }

    return api<Ride>(
        `/rides/${rideId}/cancel`,
        {
            method: "POST",
            body: JSON.stringify(body),
        },
    );
}

export type AdminRide = Ride & {
    payment?: {
        id: string;
        amount: number;
        tipAmount?: number;
        currency: string;
        method: PaymentMethod;
        status: string;
    } | null;
    refund?: {
        id: string;
        amount: number;
        currency: string;
        status: "PENDING" | "PROCESSING" | "SUCCEEDED" | "FAILED";
        reason?: string | null;
    } | null;
};

export type AdminRidesResponse = {
    items: AdminRide[];
    meta: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasPreviousPage: boolean;
        hasNextPage: boolean;
    };
};

export async function getAdminRides(params: {
    page?: number;
    limit?: number;
    status?: RideStatus;
    search?: string;
} = {}) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.status) query.set("status", params.status);
    if (params.search?.trim()) query.set("search", params.search.trim());

    const qs = query.toString();
    return api<AdminRidesResponse>(`/rides${qs ? `?${qs}` : ""}`);
}

export async function matchRideDriver(rideId: string) {
    return api<Ride>(`/rides/${rideId}/match-driver`, {
        method: "POST",
    });
}

export async function getRideRefund(
    rideId: string,
) {
    try {
        return await api<{
            id: string;
            rideId: string;
            paymentId: string;
            amount: number;
            currency: string;
            status: "PENDING" | "PROCESSING" | "SUCCEEDED" | "FAILED";
            reason?: string | null;
            failureReason?: string | null;
            createdAt: string;
            updatedAt: string;
            completedAt?: string | null;
        }>(`/rides/${rideId}/refund`);
    } catch {
        return null;
    }
}

export type RideRequest = Ride & {
    rider: {
        id: string;
        name: string;
    };
};

export type DriverRideRequest = RideRequest;

export async function getRideRequests() {
    return api<RideRequest[]>(
        "/rides/driver/requests",
    );
}

export async function getDriverRideRequests() {
    return getRideRequests();
}

export async function acceptRide(
    rideId: string,
) {
    return api<{
        accepted: boolean;
        ride: Ride;
    }>(
        `/rides/${rideId}/accept`,
        {
            method: "POST",
        },
    );
}

export async function getDriverCurrentRide() {
    return api<Ride | null>("/rides/driver/current");
}

export type RideReceiptData = {
    rideId: string;
    status: RideStatus;
    rideType: RideType;
    pickupLocation: RideLocation;
    destinationLocation: RideLocation;
    distanceKm: number;
    durationMinutes: number;
    fare: number;
    currency: "INR";
    paymentMethod: PaymentMethod;
    completedAt: string | null;
};

export async function getRideReceipt(rideId: string) {
    return api<RideReceiptData>(`/rides/${rideId}/receipt`);
}

export type RideReview = {
    id: string;
    rideId: string;
    reviewerId: string;
    revieweeId: string;
    rating: number;
    comment: string | null;
    createdAt: string;
    updatedAt: string;
};

export type CreateRideReviewPayload = {
    rating: number;
    comment?: string;
};

export type UserRatingSummary = {
    averageRating: number | null;
    totalRatings: number;
};

export async function createRideReview(
    rideId: string,
    payload: CreateRideReviewPayload,
) {
    return api<RideReview>(`/rides/${rideId}/review`, {
        method: "POST",
        body: JSON.stringify(payload),
    });
}

export async function getMyRideReview(rideId: string) {
    return api<RideReview | null>(`/rides/${rideId}/review`);
}

export async function getUserRatingSummary(userId: string = "me") {
    return api<UserRatingSummary>(`/users/${userId}/rating`);
}