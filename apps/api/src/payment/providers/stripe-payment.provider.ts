import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { PaymentStatus, RefundStatus } from "@prisma/client";
import Stripe from "stripe";
import type {
    PaymentProvider,
    PaymentProviderInput,
    PaymentProviderResult,
    RefundProviderInput,
    RefundProviderResult,
} from "./payment-provider.interface";

@Injectable()
export class StripePaymentProvider implements PaymentProvider {
    readonly providerName = "stripe";
    private readonly stripe: Stripe | null = null;
    private readonly logger = new Logger(StripePaymentProvider.name);

    constructor(@Optional() @Inject("STRIPE_SECRET_KEY") apiKey?: string) {
        const key = apiKey ?? process.env.STRIPE_SECRET_KEY;
        if (key) {
            this.stripe = new Stripe(key, {
                apiVersion: "2025-02-24.acacia" as any,
                typescript: true,
            });
            this.logger.log("Stripe client initialized successfully.");
        } else {
            this.logger.warn(
                "STRIPE_SECRET_KEY not set. StripePaymentProvider operating in unconfigured mode.",
            );
        }
    }

    get isConfigured(): boolean {
        return this.stripe !== null;
    }

    /**
     * Creates a Stripe PaymentIntent for a ride.
     * Uses two-phase authorization (`capture_method: 'manual'`) like Uber.
     */
    async createPayment(input: PaymentProviderInput): Promise<PaymentProviderResult> {
        if (!this.stripe) {
            return {
                provider: this.providerName,
                providerPaymentId: `stripe_mock_${input.paymentId}`,
                status: PaymentStatus.PROCESSING,
                clientSecret: `mock_pi_secret_${input.paymentId}`,
            };
        }

        try {
            const amountInCents = Math.round(input.amount * 100);
            const currency = (input.currency || "INR").toLowerCase();

            const paymentIntent = await this.stripe.paymentIntents.create({
                amount: amountInCents,
                currency,
                capture_method: "manual",
                automatic_payment_methods: { enabled: true },
                metadata: {
                    paymentId: input.paymentId,
                    ...(input.metadata || {}),
                },
            });

            return {
                provider: this.providerName,
                providerPaymentId: paymentIntent.id,
                status: this.mapStripeStatusToPaymentStatus(paymentIntent.status),
                clientSecret: paymentIntent.client_secret ?? undefined,
            };
        } catch (err) {
            this.logger.error("Failed to create Stripe PaymentIntent", err);
            return {
                provider: this.providerName,
                providerPaymentId: `err_${input.paymentId}`,
                status: PaymentStatus.FAILED,
                failureReason: err instanceof Error ? err.message : "Stripe creation error",
            };
        }
    }

    /**
     * Checks or retrieves status of an existing PaymentIntent.
     */
    async processPayment(
        paymentId: string,
        simulateResult?: "success" | "failure",
    ): Promise<PaymentProviderResult> {
        if (!this.stripe) {
            const isSuccess = simulateResult !== "failure";
            return {
                provider: this.providerName,
                providerPaymentId: `stripe_mock_${paymentId}`,
                status: isSuccess ? PaymentStatus.SUCCEEDED : PaymentStatus.FAILED,
                failureReason: isSuccess ? undefined : "Simulated Stripe card decline",
            };
        }

        try {
            const intent = await this.stripe.paymentIntents.retrieve(paymentId);
            return {
                provider: this.providerName,
                providerPaymentId: intent.id,
                status: this.mapStripeStatusToPaymentStatus(intent.status),
                clientSecret: intent.client_secret ?? undefined,
                failureReason: intent.last_payment_error?.message,
            };
        } catch (err) {
            return {
                provider: this.providerName,
                providerPaymentId: paymentId,
                status: PaymentStatus.FAILED,
                failureReason: err instanceof Error ? err.message : "Stripe retrieval error",
            };
        }
    }

    /**
     * Captures a pre-authorized PaymentIntent when ride is completed.
     */
    async capturePayment(
        providerPaymentId: string,
        amount?: number,
    ): Promise<PaymentProviderResult> {
        if (!this.stripe) {
            return {
                provider: this.providerName,
                providerPaymentId,
                status: PaymentStatus.SUCCEEDED,
            };
        }

        try {
            const captureOptions: Stripe.PaymentIntentCaptureParams = {};
            if (amount && amount > 0) {
                captureOptions.amount_to_capture = Math.round(amount * 100);
            }

            const captured = await this.stripe.paymentIntents.capture(
                providerPaymentId,
                captureOptions,
            );

            return {
                provider: this.providerName,
                providerPaymentId: captured.id,
                status: this.mapStripeStatusToPaymentStatus(captured.status),
            };
        } catch (err) {
            this.logger.error(`Failed to capture Stripe PaymentIntent ${providerPaymentId}`, err);
            return {
                provider: this.providerName,
                providerPaymentId,
                status: PaymentStatus.FAILED,
                failureReason: err instanceof Error ? err.message : "Capture failed",
            };
        }
    }

    /**
     * Cancels a pre-authorized PaymentIntent if ride is cancelled with 0 fee.
     */
    async cancelPayment(
        providerPaymentId: string,
        reason?: string,
    ): Promise<PaymentProviderResult> {
        if (!this.stripe) {
            return {
                provider: this.providerName,
                providerPaymentId,
                status: PaymentStatus.CANCELLED,
            };
        }

        try {
            const cancelled = await this.stripe.paymentIntents.cancel(providerPaymentId, {
                cancellation_reason: "abandoned",
            });

            return {
                provider: this.providerName,
                providerPaymentId: cancelled.id,
                status: PaymentStatus.CANCELLED,
            };
        } catch (err) {
            this.logger.error(`Failed to cancel Stripe PaymentIntent ${providerPaymentId}`, err);
            return {
                provider: this.providerName,
                providerPaymentId,
                status: PaymentStatus.FAILED,
                failureReason: err instanceof Error ? err.message : "Cancellation failed",
            };
        }
    }

    /**
     * Issues an idempotent refund against a Stripe PaymentIntent or Charge.
     */
    async refundPayment(input: RefundProviderInput): Promise<RefundProviderResult> {
        if (!this.stripe || !input.providerPaymentId) {
            return {
                provider: this.providerName,
                providerRefundId: `stripe_re_${input.refundId}`,
                status: RefundStatus.SUCCEEDED,
            };
        }

        try {
            const refund = await this.stripe.refunds.create(
                {
                    payment_intent: input.providerPaymentId,
                    amount: Math.round(input.amount * 100),
                    reason: "requested_by_customer",
                    metadata: {
                        refundId: input.refundId,
                        paymentId: input.paymentId,
                    },
                },
                {
                    idempotencyKey: input.idempotencyKey,
                },
            );

            return {
                provider: this.providerName,
                providerRefundId: refund.id,
                status: refund.status === "succeeded" ? RefundStatus.SUCCEEDED : RefundStatus.PROCESSING,
            };
        } catch (err) {
            this.logger.error(`Failed to process Stripe refund for ${input.refundId}`, err);
            return {
                provider: this.providerName,
                providerRefundId: `err_re_${input.refundId}`,
                status: RefundStatus.FAILED,
                failureReason: err instanceof Error ? err.message : "Stripe refund error",
            };
        }
    }

    /**
     * Constructs and cryptographically verifies a Stripe Webhook Event.
     */
    constructEvent(
        payload: string | Buffer,
        signature: string,
        webhookSecret: string,
    ): Stripe.Event {
        if (!this.stripe) {
            throw new Error("Stripe is not configured");
        }
        return this.stripe.webhooks.constructEvent(payload, signature, webhookSecret);
    }

    private mapStripeStatusToPaymentStatus(status: Stripe.PaymentIntent.Status): PaymentStatus {
        switch (status) {
            case "succeeded":
                return PaymentStatus.SUCCEEDED;
            case "requires_capture":
            case "processing":
                return PaymentStatus.PROCESSING;
            case "canceled":
                return PaymentStatus.CANCELLED;
            case "requires_payment_method":
            case "requires_action":
            default:
                return PaymentStatus.PENDING;
        }
    }
}
