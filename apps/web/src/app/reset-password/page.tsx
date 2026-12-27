"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";

import { AuthHeader } from "@/components/auth/auth-header";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resetPassword } from "@/lib/auth";

export default function ResetPasswordPage() {
    return (
        <AuthShell>
            <div className="rounded-[28px] border border-rf-border bg-white p-6 shadow-[0_20px_60px_rgba(7,20,31,0.08)] sm:p-8">
                <AuthHeader
                    title="Choose a new password"
                    description="Use at least 8 characters. All existing sessions will be signed out."
                />
                <Suspense fallback={<p className="text-sm text-rf-muted">Loading...</p>}>
                    <ResetPasswordForm />
                </Suspense>
            </div>
        </AuthShell>
    );
}

function ResetPasswordForm() {
    const searchParams = useSearchParams();
    const token = searchParams.get("token") ?? "";

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    if (!token) {
        return (
            <div className="space-y-4">
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    Missing password reset token. Please request a new reset link.
                </div>
                <Link href="/forgot-password" className="block">
                    <Button variant="primary" className="w-full">
                        Request reset link
                    </Button>
                </Link>
            </div>
        );
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");

        if (password.length < 8) {
            setError("Password must be at least 8 characters long.");
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        try {
            setLoading(true);
            const result = await resetPassword(token, password);
            setSuccess(result.message);
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to reset password. Request a new link and try again.",
            );
        } finally {
            setLoading(false);
        }
    }

    if (success) {
        return (
            <div className="space-y-4">
                <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-2xl border border-[var(--rf-green)]/30 bg-[var(--rf-green)]/10 p-4 text-sm text-[var(--rf-green-dark)]"
                >
                    <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                    <p>{success}</p>
                </div>
                <Link href="/login" className="block">
                    <Button variant="primary" className="w-full">
                        Sign in
                    </Button>
                </Link>
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
                <label htmlFor="new-password" className="mb-2 block text-sm font-semibold">
                    New password
                </label>
                <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={!!error}
                />
            </div>

            <div>
                <label htmlFor="confirm-password" className="mb-2 block text-sm font-semibold">
                    Confirm password
                </label>
                <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    aria-invalid={!!error}
                />
            </div>

            {error && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">
                    {error}
                </div>
            )}

            <Button type="submit" disabled={loading} className="w-full">
                {loading ? "Updating password..." : "Reset password"}
            </Button>

            <p className="text-center text-sm text-rf-muted">
                <Link href="/login" className="font-semibold text-rf-green-dark hover:underline">
                    Back to sign in
                </Link>
            </p>
        </form>
    );
}
