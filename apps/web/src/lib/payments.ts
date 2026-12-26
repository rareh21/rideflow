import { api } from "./api";
import type { PaymentMethod } from "./rides";

export type PaymentStatus =
    | "PENDING"
    | "PROCESSING"
    | "SUCCEEDED"
    | "FAILED"
    | "CANCELLED";

export type Payment = {
    id: string;
    rideId: string;
    userId: string;
    amount: number;
    tipAmount?: number;
    totalAmount?: number;
    currency: string;
    method: PaymentMethod;
    status: PaymentStatus;
    provider?: string | null;
    failureReason?: string | null;
    createdAt: string;
    updatedAt: string;
};

export type RefundStatus =
    | "PENDING"
    | "PROCESSING"
    | "SUCCEEDED"
    | "FAILED";

export type Refund = {
    id: string;
    rideId: string;
    paymentId: string;
    userId: string;
    amount: number;
    currency: string;
    status: RefundStatus;
    reason?: string | null;
    failureReason?: string | null;
    createdAt: string;
    updatedAt: string;
    completedAt?: string | null;
};

export type ProcessPaymentPayload = {
    simulateResult?: "success" | "failure";
};

/**
 * Creates or retrieves the canonical Payment record for a ride.
 * Amount is ALWAYS derived server-side from ride.estimatedFare.
 */
export async function createRidePayment(rideId: string): Promise<Payment> {
    return api<Payment>(`/payments/ride/${rideId}`, {
        method: "POST",
    });
}

/**
 * Retrieves sanitized payment details for a specific ride.
 */
export async function getRidePayment(rideId: string): Promise<Payment> {
    return api<Payment>(`/payments/ride/${rideId}`);
}

/**
 * Retrieves payment details by payment ID.
 */
export async function getPayment(paymentId: string): Promise<Payment> {
    return api<Payment>(`/payments/${paymentId}`);
}

/**
 * Retrieves all payments for the authenticated rider.
 */
export async function getMyPayments(): Promise<Payment[]> {
    return api<Payment[]>("/payments/me");
}

/**
 * Retries or processes a pending/failed payment via provider.
 */
export async function processPayment(
    paymentId: string,
    payload?: ProcessPaymentPayload,
): Promise<Payment> {
    return api<Payment>(`/payments/${paymentId}/process`, {
        method: "POST",
        body: payload ? JSON.stringify(payload) : undefined,
    });
}

/**
 * Retrieves sanitized refund details for a specific ride.
 */
export async function getRideRefund(rideId: string): Promise<Refund | null> {
    try {
        return await api<Refund>(`/rides/${rideId}/refund`);
    } catch {
        return null;
    }
}

/**
 * Retrieves sanitized refund details by payment ID.
 */
export async function getPaymentRefund(paymentId: string): Promise<Refund | null> {
    try {
        return await api<Refund>(`/payments/${paymentId}/refund`);
    } catch {
        return null;
    }
}
/**
 * Adds an in-app tip to a completed ride payment.
 */
export async function addRideTip(rideId: string, amount: number): Promise<Payment> {
    return api<Payment>(`/payments/ride/${rideId}/tip`, {
        method: "POST",
        body: JSON.stringify({ amount }),
    });
}
export type AdminPayment = Payment & {
    user: {
        id: string;
        name: string;
        email: string;
    };
    ride: {
        id: string;
        status: string;
        rideType: string;
        estimatedFare: number;
    };
    refund?: {
        id: string;
        amount: number;
        currency: string;
        status: RefundStatus;
        reason?: string | null;
    } | null;
};

export type AdminPaymentsResponse = {
    items: AdminPayment[];
    summary: {
        totalPayments: number;
        totalFareAmount: number;
        totalTipAmount: number;
        totalVolume: number;
    };
    meta: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasPreviousPage: boolean;
        hasNextPage: boolean;
    };
};

export type AdminRefund = Refund & {
    user: {
        id: string;
        name: string;
        email: string;
    };
    ride: {
        id: string;
        status: string;
        rideType: string;
    };
    payment: {
        id: string;
        method: PaymentMethod;
        status: PaymentStatus;
        amount: number;
    };
    job?: {
        id: string;
        status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
        attempts: number;
        maxAttempts: number;
        lastError?: string | null;
        nextRetryAt: string;
    } | null;
};

export type AdminRefundsResponse = {
    items: AdminRefund[];
    meta: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasPreviousPage: boolean;
        hasNextPage: boolean;
    };
};

export async function getAdminPayments(params: {
    page?: number;
    limit?: number;
    status?: PaymentStatus;
    method?: PaymentMethod;
    search?: string;
} = {}): Promise<AdminPaymentsResponse> {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.status) query.set("status", params.status);
    if (params.method) query.set("method", params.method);
    if (params.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return api<AdminPaymentsResponse>(`/payments${qs ? `?${qs}` : ""}`);
}

export async function getAdminRefunds(params: {
    page?: number;
    limit?: number;
    status?: RefundStatus;
    search?: string;
} = {}): Promise<AdminRefundsResponse> {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.status) query.set("status", params.status);
    if (params.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return api<AdminRefundsResponse>(`/payments/refunds${qs ? `?${qs}` : ""}`);
}

export async function retryAdminRefund(refundId: string): Promise<{
    refund: Refund;
    jobId: string;
    queued: boolean;
}> {
    return api(`/payments/refunds/${refundId}/retry`, {
        method: "POST",
    });
}

/**
 * Creates or retrieves a Stripe PaymentIntent for a ride.
 * Returns clientSecret for confirming via Stripe Elements or Apple Pay.
 */
export async function createRidePaymentIntent(rideId: string): Promise<Payment & { clientSecret?: string }> {
    return api<Payment & { clientSecret?: string }>(`/payments/ride/${rideId}/intent`, {
        method: "POST",
    });
}
