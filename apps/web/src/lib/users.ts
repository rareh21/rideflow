import { api } from "@/lib/api";
import type { UserRole } from "@/types/auth";

export type UserProfile = {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    createdAt: string;
    updatedAt: string;
};

export type UpdateProfilePayload = {
    name?: string;
    email?: string;
};

export type UserPreferences = {
    id: string;
    userId: string;
    defaultPaymentMethod: "UPI" | "CARD" | "CASH";
    rideNotificationsEnabled: boolean;
    promotionalNotificationsEnabled: boolean;
    createdAt: string;
    updatedAt: string;
};

export type UpdatePreferencesPayload = Partial<
    Pick<
        UserPreferences,
        | "defaultPaymentMethod"
        | "rideNotificationsEnabled"
        | "promotionalNotificationsEnabled"
    >
>;

export type AdminUser = {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    createdAt: string;
    updatedAt: string;
    riderTripsCount: number;
    driver: {
        id: string;
        status: "OFFLINE" | "AVAILABLE" | "BUSY";
        licenseNumber: string | null;
        vehicle: {
            make: string;
            model: string;
            year: number;
            plateNumber: string;
        } | null;
    } | null;
    driverApplication: {
        id: string;
        status: "PENDING" | "APPROVED" | "REJECTED";
    } | null;
};

export type AdminUsersResponse = {
    items: AdminUser[];
    meta: {
        total: number;
        page: number;
        limit: number;
        totalPages: number;
        hasPreviousPage: boolean;
        hasNextPage: boolean;
    };
};

export function getAdminUsers(params: {
    page?: number;
    limit?: number;
    role?: UserRole;
    search?: string;
} = {}) {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.role) query.set("role", params.role);
    if (params.search?.trim()) query.set("search", params.search.trim());

    const qs = query.toString();
    return api<AdminUsersResponse>(`/users${qs ? `?${qs}` : ""}`);
}

export function getUserProfile() {
    return api<UserProfile>("/users/me");
}

export function updateUserProfile(
    payload: UpdateProfilePayload,
) {
    return api<UserProfile>("/users/me", {
        method: "PATCH",
        body: JSON.stringify(payload),
    });
}

export function getUserPreferences() {
    return api<UserPreferences>("/users/me/preferences");
}

export function updateUserPreferences(
    payload: UpdatePreferencesPayload,
) {
    return api<UserPreferences>("/users/me/preferences", {
        method: "PATCH",
        body: JSON.stringify(payload),
    });
}

export type SavedPlace = {
    id: string;
    userId: string;
    label: string;
    address: string;
    latitude: number;
    longitude: number;
    createdAt: string;
    updatedAt: string;
};

export type CreateSavedPlaceInput = {
    label: string;
    address: string;
    latitude: number;
    longitude: number;
};

export async function getSavedPlaces() {
    return api<SavedPlace[]>("/users/me/saved-places");
}

export async function createSavedPlace(
    data: CreateSavedPlaceInput,
) {
    return api<SavedPlace>("/users/me/saved-places", {
        method: "POST",
        body: JSON.stringify(data),
    });
}

export async function updateSavedPlace(
    id: string,
    data: Partial<CreateSavedPlaceInput>,
) {
    return api<SavedPlace>(
        `/users/me/saved-places/${id}`,
        {
            method: "PATCH",
            body: JSON.stringify(data),
        },
    );
}

export async function deleteSavedPlace(id: string) {
    return api<{ success: boolean }>(
        `/users/me/saved-places/${id}`,
        {
            method: "DELETE",
        },
    );
}

export async function changePassword(data: {
    currentPassword: string;
    newPassword: string;
}) {
    return api<{ success: boolean }>(
        "/users/me/security/password",
        {
            method: "PATCH",
            body: JSON.stringify(data),
        },
    );
}