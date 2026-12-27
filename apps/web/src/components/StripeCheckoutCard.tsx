"use client";

import { useMemo, useState } from "react";
import { loadStripe } from "@stripe/stripe-js";
import {
    Elements,
    PaymentElement,
    useElements,
    useStripe,
} from "@stripe/react-stripe-js";
import { AlertCircle, CheckCircle2, CreditCard, Loader2, Lock } from "lucide-react";

import { createRidePaymentIntent } from "@/lib/payments";
import { Button } from "@/components/ui/button";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

type StripeCheckoutCardProps = {
    rideId: string;
    amount: number;
    currency?: string;
    onPaymentSuccess?: () => void;
};

export function StripeCheckoutCard({
    rideId,
    amount,
    currency = "INR",
    onPaymentSuccess,
}: StripeCheckoutCardProps) {
    const [clientSecret, setClientSecret] = useState<string | null>(null);
    const [loadingIntent, setLoadingIntent] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [mockMessage, setMockMessage] = useState<string | null>(null);

    const stripePromise = useMemo(
        () => (publishableKey ? loadStripe(publishableKey) : null),
        [],
    );

    if (!publishableKey || !stripePromise) {
        return (
            <section className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-5 shadow-sm">
                <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--rf-surface-muted)] text-[var(--rf-green-dark)]">
                        <CreditCard size={18} />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-[var(--rf-midnight)]">
                            Card Checkout (Demo Mode)
                        </h3>
                        <p className="mt-1 text-xs leading-5 text-[var(--rf-muted)]">
                            Stripe Elements checkout is ready and activates automatically when{" "}
                            <code className="rounded bg-[var(--rf-surface-muted)] px-1 py-0.5 text-[11px]">
                                NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
                            </code>{" "}
                            is configured.
                        </p>
                    </div>
                </div>
            </section>
        );
    }

    async function handleStartCheckout() {
        try {
            setLoadingIntent(true);
            setError(null);
            setMockMessage(null);
            const result = await createRidePaymentIntent(rideId);

            if (!result.clientSecret) {
                setError("Unable to initialize Stripe PaymentIntent for this ride.");
                return;
            }

            if (result.clientSecret.startsWith("mock_pi_secret_")) {
                setMockMessage("Backend is running in mock payment mode (no live Stripe charge created).");
                return;
            }

            setClientSecret(result.clientSecret);
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Failed to initialize checkout.",
            );
        } finally {
            setLoadingIntent(false);
        }
    }

    return (
        <section className="rounded-3xl border border-[var(--rf-border)] bg-[var(--rf-surface)] p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--rf-green)]/15 text-[var(--rf-green-dark)]">
                        <CreditCard size={18} />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-[var(--rf-midnight)]">
                            Pay Securely with Stripe
                        </h3>
                        <p className="text-xs text-[var(--rf-muted)]">
                            Amount due: {currency} {amount}
                        </p>
                    </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--rf-surface-muted)] px-2.5 py-1 text-[11px] font-semibold text-[var(--rf-muted)]">
                    <Lock size={12} />
                    Encrypted
                </span>
            </div>

            {error && (
                <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {mockMessage && (
                <div role="status" className="mt-4 flex items-start gap-2 rounded-2xl border border-[var(--rf-green)]/30 bg-[var(--rf-green)]/10 p-3 text-xs text-[var(--rf-green-dark)]">
                    <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
                    <span>{mockMessage}</span>
                </div>
            )}

            {!clientSecret ? (
                <Button
                    variant="primary"
                    disabled={loadingIntent}
                    onClick={() => void handleStartCheckout()}
                    className="mt-5 w-full"
                >
                    {loadingIntent ? (
                        <>
                            <Loader2 size={16} className="animate-spin" />
                            Preparing checkout...
                        </>
                    ) : (
                        <>
                            <CreditCard size={16} />
                            Pay {currency} {amount}
                        </>
                    )}
                </Button>
            ) : (
                <div className="mt-5">
                    <Elements stripe={stripePromise} options={{ clientSecret }}>
                        <CheckoutForm
                            amount={amount}
                            currency={currency}
                            onSuccess={() => {
                                setClientSecret(null);
                                onPaymentSuccess?.();
                            }}
                        />
                    </Elements>
                </div>
            )}
        </section>
    );
}

function CheckoutForm({
    amount,
    currency,
    onSuccess,
}: {
    amount: number;
    currency: string;
    onSuccess: () => void;
}) {
    const stripe = useStripe();
    const elements = useElements();
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [succeeded, setSucceeded] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (!stripe || !elements || submitting) {
            return;
        }

        try {
            setSubmitting(true);
            setError(null);

            const result = await stripe.confirmPayment({
                elements,
                redirect: "if_required",
            });

            if (result.error) {
                setError(result.error.message ?? "Payment confirmation failed.");
                return;
            }

            setSucceeded(true);
            onSuccess();
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Payment confirmation failed.",
            );
        } finally {
            setSubmitting(false);
        }
    }

    if (succeeded) {
        return (
            <div className="flex items-center gap-2 rounded-2xl bg-[var(--rf-green)]/15 p-4 text-sm font-semibold text-[var(--rf-green-dark)]">
                <CheckCircle2 size={18} />
                Payment confirmed successfully.
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <PaymentElement />

            {error && (
                <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {error}
                </div>
            )}

            <Button
                type="submit"
                variant="primary"
                disabled={!stripe || !elements || submitting}
                className="w-full"
            >
                {submitting ? (
                    <>
                        <Loader2 size={16} className="animate-spin" />
                        Confirming...
                    </>
                ) : (
                    `Confirm ${currency} ${amount}`
                )}
            </Button>
        </form>
    );
}
