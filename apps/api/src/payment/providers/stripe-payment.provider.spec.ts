import { PaymentMethod, PaymentStatus, RefundStatus } from "@prisma/client";
import { StripePaymentProvider } from "./stripe-payment.provider";

describe("StripePaymentProvider", () => {
    describe("Unconfigured mode (no API key)", () => {
        let provider: StripePaymentProvider;

        beforeEach(() => {
            provider = new StripePaymentProvider(undefined);
        });

        it("indicates not configured", () => {
            expect(provider.isConfigured).toBe(false);
            expect(provider.providerName).toBe("stripe");
        });

        it("creates a payment intent with simulated fallback secret", async () => {
            const result = await provider.createPayment({
                paymentId: "pay-1",
                amount: 350,
                currency: "INR",
                method: PaymentMethod.CARD,
            });

            expect(result.provider).toBe("stripe");
            expect(result.status).toBe(PaymentStatus.PROCESSING);
            expect(result.clientSecret).toContain("mock_pi_secret_pay-1");
        });

        it("processes payment fallback deterministically", async () => {
            const success = await provider.processPayment("pay-1", "success");
            expect(success.status).toBe(PaymentStatus.SUCCEEDED);

            const failure = await provider.processPayment("pay-1", "failure");
            expect(failure.status).toBe(PaymentStatus.FAILED);
        });

        it("captures payment fallback successfully", async () => {
            const result = await provider.capturePayment("pi_123", 350);
            expect(result.status).toBe(PaymentStatus.SUCCEEDED);
        });

        it("cancels payment fallback successfully", async () => {
            const result = await provider.cancelPayment("pi_123");
            expect(result.status).toBe(PaymentStatus.CANCELLED);
        });

        it("refunds payment fallback successfully", async () => {
            const result = await provider.refundPayment({
                refundId: "ref-1",
                paymentId: "pay-1",
                providerPaymentId: "pi_123",
                amount: 350,
                currency: "INR",
                idempotencyKey: "idem-1",
            });
            expect(result.status).toBe(RefundStatus.SUCCEEDED);
        });
    });

    describe("Configured mode (with mock Stripe SDK)", () => {
        let provider: StripePaymentProvider;
        let mockStripe: any;

        beforeEach(() => {
            mockStripe = {
                paymentIntents: {
                    create: jest.fn().mockResolvedValue({
                        id: "pi_stripe_test_123",
                        status: "requires_capture",
                        client_secret: "pi_test_secret_456",
                    }),
                    retrieve: jest.fn().mockResolvedValue({
                        id: "pi_stripe_test_123",
                        status: "succeeded",
                        client_secret: "pi_test_secret_456",
                    }),
                    capture: jest.fn().mockResolvedValue({
                        id: "pi_stripe_test_123",
                        status: "succeeded",
                    }),
                    cancel: jest.fn().mockResolvedValue({
                        id: "pi_stripe_test_123",
                        status: "canceled",
                    }),
                },
                refunds: {
                    create: jest.fn().mockResolvedValue({
                        id: "re_stripe_test_789",
                        status: "succeeded",
                    }),
                },
                webhooks: {
                    constructEvent: jest.fn().mockReturnValue({
                        type: "payment_intent.succeeded",
                        data: { object: { id: "pi_stripe_test_123" } },
                    }),
                },
            };

            provider = new StripePaymentProvider("sk_test_mock_key_123");
            // Inject mock Stripe client
            (provider as any).stripe = mockStripe;
        });

        it("creates two-phase manual capture PaymentIntent on Stripe", async () => {
            const result = await provider.createPayment({
                paymentId: "pay-live-1",
                amount: 450,
                currency: "INR",
                method: PaymentMethod.CARD,
            });

            expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith({
                amount: 45000, // 450 * 100 paise
                currency: "inr",
                capture_method: "manual",
                automatic_payment_methods: { enabled: true },
                metadata: {
                    paymentId: "pay-live-1",
                },
            });
            expect(result.providerPaymentId).toBe("pi_stripe_test_123");
            expect(result.clientSecret).toBe("pi_test_secret_456");
            expect(result.status).toBe(PaymentStatus.PROCESSING);
        });

        it("captures authorized PaymentIntent upon completion", async () => {
            const result = await provider.capturePayment("pi_stripe_test_123", 450);

            expect(mockStripe.paymentIntents.capture).toHaveBeenCalledWith(
                "pi_stripe_test_123",
                { amount_to_capture: 45000 },
            );
            expect(result.status).toBe(PaymentStatus.SUCCEEDED);
        });

        it("cancels PaymentIntent on zero-fee ride cancellation", async () => {
            const result = await provider.cancelPayment("pi_stripe_test_123");

            expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith(
                "pi_stripe_test_123",
                { cancellation_reason: "abandoned" },
            );
            expect(result.status).toBe(PaymentStatus.CANCELLED);
        });

        it("creates an idempotent Stripe refund", async () => {
            const result = await provider.refundPayment({
                refundId: "ref-live-1",
                paymentId: "pay-live-1",
                providerPaymentId: "pi_stripe_test_123",
                amount: 450,
                currency: "INR",
                idempotencyKey: "idem-live-1",
            });

            expect(mockStripe.refunds.create).toHaveBeenCalledWith(
                {
                    payment_intent: "pi_stripe_test_123",
                    amount: 45000,
                    reason: "requested_by_customer",
                    metadata: {
                        refundId: "ref-live-1",
                        paymentId: "pay-live-1",
                    },
                },
                { idempotencyKey: "idem-live-1" },
            );
            expect(result.status).toBe(RefundStatus.SUCCEEDED);
            expect(result.providerRefundId).toBe("re_stripe_test_789");
        });

        it("verifies and constructs webhook events", () => {
            const event = provider.constructEvent(
                '{"type":"payment_intent.succeeded"}',
                "sig_test_123",
                "whsec_test_secret",
            );

            expect(mockStripe.webhooks.constructEvent).toHaveBeenCalledWith(
                '{"type":"payment_intent.succeeded"}',
                "sig_test_123",
                "whsec_test_secret",
            );
            expect(event.type).toBe("payment_intent.succeeded");
        });
    });
});
