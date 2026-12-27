"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { CheckCircle2 } from "lucide-react";

import { AuthHeader } from "@/components/auth/auth-header";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { forgotPassword } from "@/lib/auth";

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [resetToken, setResetToken] = useState<string | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setMessage("");
        setResetToken(null);

        if (!email.trim()) {
            setError("Please enter your account email address.");
            return;
        }

        try {
            setLoading(true);
            const result = await forgotPassword(email.trim());
            setMessage(result.message);
            if (result.resetToken) {
                setResetToken(result.resetToken);
            }
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to process password reset right now.",
            );
        } finally {
            setLoading(false);
        }
    }

    return (
        <AuthShell>
            <div className="rounded-[28px] border border-rf-border bg-white p-6 shadow-[0_20px_60px_rgba(7,20,31,0.08)] sm:p-8">
                <AuthHeader
                    title="Reset your password"
                    description="Enter your email to generate a 15-minute reset link."
                />

                {message ? (
                    <div className="space-y-4">
                        <div
                            role="status"
                            className="flex items-start gap-2.5 rounded-2xl border border-[var(--rf-green)]/30 bg-[var(--rf-green)]/10 p-4 text-sm text-[var(--rf-green-dark)]"
                        >
                            <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
                            <p>{message}</p>
                        </div>

                        {resetToken && (
                            <div className="rounded-2xl border border-[var(--rf-border)] bg-[var(--rf-surface-muted)] p-4 text-xs text-[var(--rf-muted)]">
                                <p className="font-semibold text-[var(--rf-midnight)]">
                                    Demo reset link ready (valid 15 minutes)
                                </p>
                                <Link
                                    href={`/reset-password?token=${encodeURIComponent(resetToken)}`}
                                    className="mt-3 block"
                                >
                                    <Button variant="primary" className="w-full">
                                        Reset password now
                                    </Button>
                                </Link>
                            </div>
                        )}

                        <p className="text-center text-sm text-rf-muted">
                            <Link href="/login" className="font-semibold text-rf-green-dark hover:underline">
                                Back to sign in
                            </Link>
                        </p>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} noValidate className="space-y-5">
                        <div>
                            <label htmlFor="forgot-email" className="mb-2 block text-sm font-semibold">
                                Email
                            </label>
                            <Input
                                id="forgot-email"
                                type="email"
                                autoComplete="email"
                                placeholder="you@example.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                aria-invalid={!!error}
                            />
                        </div>

                        {error && (
                            <div
                                role="alert"
                                className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700"
                            >
                                {error}
                            </div>
                        )}

                        <Button type="submit" disabled={loading} className="w-full">
                            {loading ? "Sending link..." : "Send reset link"}
                        </Button>

                        <p className="text-center text-sm text-rf-muted">
                            Remembered your password?{" "}
                            <Link href="/login" className="font-semibold text-rf-green-dark hover:underline">
                                Sign in
                            </Link>
                        </p>
                    </form>
                )}
            </div>
        </AuthShell>
    );
}
