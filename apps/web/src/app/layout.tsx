import type { Metadata } from "next";
import { AuthProvider } from "@/context/auth-context";
import "./globals.css";
import { AuthorizationProvider } from "@/components/auth/authorization-context";
import { AppShell } from "@/components/navigation/AppShell";
import { DemoBanner } from "@/components/DemoBanner";

export const metadata: Metadata = {
    title: "RideFlow — Ride-Hailing Platform Demo",
    description:
        "Full-stack role-based ride-hailing platform built with Next.js, NestJS, Prisma, PostgreSQL, and Socket.IO.",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en">
            <body>
                <DemoBanner />
                <AuthProvider>
                    <AuthorizationProvider>
                        <AppShell>
                            {children}
                        </AppShell>
                    </AuthorizationProvider>
                </AuthProvider>
            </body>
        </html>
    );
}
