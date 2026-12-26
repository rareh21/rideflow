import { api } from "./api";

export type DriverApplicationStatus =
    | "PENDING"
    | "APPROVED"
    | "REJECTED";

export type DriverApplication = {
    id: string;
    status: DriverApplicationStatus;
    licenseNumber: string | null;
    rejectionReason: string | null;
    reviewedAt: string | null;
    createdAt: string;
    updatedAt: string;
};

export type CreateDriverApplicationPayload = {
    licenseNumber?: string;
};

export async function getDriverApplication() {
    return api<DriverApplication>(
        "/drivers/application",
    );
}

export async function createDriverApplication(
    payload: CreateDriverApplicationPayload,
) {
    return api<DriverApplication>(
        "/drivers/application",
        {
            method: "POST",
            body: JSON.stringify(payload),
        },
    );
}

export type AdminDriverApplication = DriverApplication & {
    userId: string;
    reviewedById: string | null;
    user: {
        id: string;
        name: string;
        email: string;
        role: string;
        createdAt: string;
    };
};

export type ReviewDriverApplicationPayload = {
    status: "APPROVED" | "REJECTED";
    rejectionReason?: string;
};

export type DriverEarningsTrip = {
    rideId: string;
    rideType: "GO" | "PLUS" | "XL";
    pickupLabel: string;
    destinationLabel: string;
    distanceKm: number;
    durationMinutes: number;
    fare: number;
    tipAmount: number;
    total: number;
    paymentMethod: "UPI" | "CARD" | "CASH";
    paymentStatus: string;
    completedAt: string;
};

export type DriverEarningsSummary = {
    currency: "INR";
    totalTrips: number;
    totalFares: number;
    totalTips: number;
    totalEarnings: number;
    todayTrips: number;
    todayEarnings: number;
    weekTrips: number;
    weekEarnings: number;
    averagePerTrip: number;
    paymentBreakdown: {
        UPI: number;
        CARD: number;
        CASH: number;
    };
    recentTrips: DriverEarningsTrip[];
};

export async function getDriverEarnings() {
    return api<DriverEarningsSummary>("/drivers/me/earnings");
}

export async function updateDriverStatusByAdmin(
    driverId: string,
    status: "OFFLINE" | "AVAILABLE",
) {
    return api<{
        id: string;
        status: DriverStatus;
        updatedAt: string;
    }>(`/drivers/${driverId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
    });
}

export async function getDriverApplications() {
    return api<AdminDriverApplication[]>("/drivers/applications");
}

export async function getDriverApplicationById(id: string) {
    return api<AdminDriverApplication>(`/drivers/applications/${id}`);
}

export async function reviewDriverApplication(
    id: string,
    payload: ReviewDriverApplicationPayload,
) {
    return api<AdminDriverApplication>(`/drivers/applications/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify(payload),
    });
}

export type DriverStatus =
    | "OFFLINE"
    | "AVAILABLE"
    | "BUSY";

export type DriverVehicle = {
    id: string;
    make: string;
    model: string;
    year: number;
    plateNumber: string;
};

export type DriverProfile = {
    id: string;
    userId: string;
    licenseNumber: string | null;
    status: DriverStatus;
    user: {
        id: string;
        name: string;
        email: string;
        role: "DRIVER";
    };
    vehicle: DriverVehicle | null;
};

export async function getMyDriver() {
    return api<DriverProfile>("/drivers/me");
}

export async function updateDriverStatus(
    status: DriverStatus,
) {
    return api<DriverProfile>("/drivers/me/status", {
        method: "PATCH",
        body: JSON.stringify({ status }),
    });
}