"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
} from "react";

import {
    getCurrentUser,
    login as loginApi,
    logout as logoutApi,
} from "@/lib/auth";

export type AuthenticatedUser = {
    userId: string;
    role: "RIDER" | "DRIVER" | "ADMIN";
};

type LoginResult = {
    accessToken: string;
    refreshToken?: string;
    user: {
        id: string;
        name: string;
        email: string;
        role: "RIDER" | "DRIVER" | "ADMIN";
    };
};

type AuthContextValue = {
    user: AuthenticatedUser | null;
    loading: boolean;
    login: (
        email: string,
        password: string
    ) => Promise<LoginResult>;
    logout: () => Promise<void>;
    refreshUser: () => Promise<void>;
};

const AuthContext =
    createContext<AuthContextValue | null>(null);

export function AuthProvider({
    children,
}: {
    children: React.ReactNode;
}) {
    const [user, setUser] =
        useState<AuthenticatedUser | null>(null);

    const [loading, setLoading] =
        useState(true);

    const refreshUser = useCallback(async () => {
        const token = sessionStorage.getItem("accessToken");
        const refreshToken = sessionStorage.getItem("refreshToken");

        if (!token && !refreshToken) {
            setUser(null);
            return;
        }

        try {
            const currentUser =
                await getCurrentUser();

            if (currentUser.accessToken) {
                sessionStorage.setItem(
                    "accessToken",
                    currentUser.accessToken,
                );
            }

            setUser({
                userId: currentUser.user.userId,
                role: currentUser.user.role,
            });
        } catch {
            sessionStorage.removeItem("accessToken");
            sessionStorage.removeItem("refreshToken");
            setUser(null);
        }
    }, []);

    useEffect(() => {
        let active = true;
        const token = sessionStorage.getItem("accessToken");
        const refreshToken = sessionStorage.getItem("refreshToken");

        if (!token && !refreshToken) {
            Promise.resolve().then(() => {
                if (!active) return;
                setUser(null);
                setLoading(false);
            });
            return () => {
                active = false;
            };
        }

        getCurrentUser()
            .then((currentUser) => {
                if (!active) return;
                if (currentUser.accessToken) {
                    sessionStorage.setItem("accessToken", currentUser.accessToken);
                }
                setUser({
                    userId: currentUser.user.userId,
                    role: currentUser.user.role,
                });
            })
            .catch(() => {
                if (!active) return;
                sessionStorage.removeItem("accessToken");
                sessionStorage.removeItem("refreshToken");
                setUser(null);
            })
            .finally(() => {
                if (!active) return;
                setLoading(false);
            });

        return () => {
            active = false;
        };
    }, []);

    const login = useCallback(
        async (
            email: string,
            password: string
        ) => {
            const result =
                await loginApi(
                    email,
                    password
                );

            sessionStorage.setItem(
                "accessToken",
                result.accessToken
            );
            if (result.refreshToken) {
                sessionStorage.setItem(
                    "refreshToken",
                    result.refreshToken
                );
            }

            setUser({
                userId: result.user.id,
                role: result.user.role,
            });

            return result;
        },
        []
    );

    const logout = useCallback(async () => {
        try {
            await logoutApi();
        } finally {
            sessionStorage.removeItem("accessToken");
            sessionStorage.removeItem("refreshToken");

            setUser(null);
        }
    }, []);

    return (
        <AuthContext.Provider
            value={{
                user,
                loading,
                login,
                logout,
                refreshUser,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context =
        useContext(AuthContext);

    if (!context) {
        throw new Error(
            "useAuth must be used inside AuthProvider"
        );
    }

    return context;
}