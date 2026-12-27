import { BadRequestException } from "@nestjs/common";
import { StripeWebhookController } from "./stripe-webhook.controller";
import type { StripePaymentProvider } from "./providers/stripe-payment.provider";
import type { PaymentService } from "./payment.service";

describe("StripeWebhookController", () => {
    let controller: StripeWebhookController;
    let mockStripeProvider: jest.Mocked<Partial<StripePaymentProvider>>;
    let mockPaymentService: jest.Mocked<Partial<PaymentService>>;

    beforeEach(() => {
        mockStripeProvider = {
            isConfigured: true,
            constructEvent: jest.fn(),
        };

        mockPaymentService = {
            handleWebhookPaymentSucceeded: jest.fn().mockResolvedValue({} as any),
            handleWebhookPaymentFailed: jest.fn().mockResolvedValue({} as any),
        };

        controller = new StripeWebhookController(
            mockStripeProvider as any,
            mockPaymentService as any,
        );
    });

    it("processes payment_intent.succeeded webhook event", async () => {
        const mockEvent = {
            type: "payment_intent.succeeded",
            data: {
                object: {
                    id: "pi_test_succeeded_123",
                },
            },
        };

        const result = await controller.handleStripeWebhook(
            undefined as any,
            { body: mockEvent } as any,
        );

        expect(result).toEqual({ received: true });
        expect(mockPaymentService.handleWebhookPaymentSucceeded).toHaveBeenCalledWith(
            "pi_test_succeeded_123",
        );
    });

    it("processes payment_intent.payment_failed webhook event with reason", async () => {
        const mockEvent = {
            type: "payment_intent.payment_failed",
            data: {
                object: {
                    id: "pi_test_failed_123",
                    last_payment_error: {
                        message: "Insufficient funds",
                    },
                },
            },
        };

        const result = await controller.handleStripeWebhook(
            undefined as any,
            { body: mockEvent } as any,
        );

        expect(result).toEqual({ received: true });
        expect(mockPaymentService.handleWebhookPaymentFailed).toHaveBeenCalledWith(
            "pi_test_failed_123",
            "Insufficient funds",
        );
    });

    it("rejects webhook if body is invalid", async () => {
        await expect(
            controller.handleStripeWebhook(undefined as any, { body: null } as any),
        ).rejects.toThrow(BadRequestException);
    });

    it("verifies cryptographic signature when webhook secret is configured", async () => {
        const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
        process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";

        try {
            (mockStripeProvider.constructEvent as jest.Mock).mockReturnValue({
                type: "payment_intent.succeeded",
                data: { object: { id: "pi_signed_123" } },
            } as any);

            const result = await controller.handleStripeWebhook(
                "valid_signature",
                { body: '{"type":"payment_intent.succeeded"}' } as any,
            );

            expect(result).toEqual({ received: true });
            expect(mockStripeProvider.constructEvent).toHaveBeenCalledWith(
                '{"type":"payment_intent.succeeded"}',
                "valid_signature",
                "whsec_test_123",
            );
        } finally {
            process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
        }
    });

    it("handles payment_intent.amount_capturable_updated, canceled, and charge.refunded", async () => {
        const previousSecret = process.env.STRIPE_WEBHOOK_SECRET;
        delete process.env.STRIPE_WEBHOOK_SECRET;
        try {
            mockPaymentService.handleWebhookAmountCapturableUpdated = jest.fn().mockResolvedValue(null);
            mockPaymentService.handleWebhookPaymentCanceled = jest.fn().mockResolvedValue(null);
            mockPaymentService.handleWebhookChargeRefunded = jest.fn().mockResolvedValue(undefined);

            await controller.handleStripeWebhook(undefined as any, {
                body: { type: "payment_intent.amount_capturable_updated", data: { object: { id: "pi_auth_1" } } },
            } as any);
            await controller.handleStripeWebhook(undefined as any, {
                body: { type: "payment_intent.canceled", data: { object: { id: "pi_cancel_1" } } },
            } as any);
            await controller.handleStripeWebhook(undefined as any, {
                body: { type: "charge.refunded", data: { object: { payment_intent: "pi_ref_1" } } },
            } as any);

            expect(mockPaymentService.handleWebhookAmountCapturableUpdated).toHaveBeenCalledWith("pi_auth_1");
            expect(mockPaymentService.handleWebhookPaymentCanceled).toHaveBeenCalledWith("pi_cancel_1");
            expect(mockPaymentService.handleWebhookChargeRefunded).toHaveBeenCalledWith("pi_ref_1");
        } finally {
            if (previousSecret !== undefined) {
                process.env.STRIPE_WEBHOOK_SECRET = previousSecret;
            }
        }
    });

    it("rejects webhook when signature header is missing but secret is configured", async () => {
        const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
        process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_123";

        try {
            await expect(
                controller.handleStripeWebhook(
                    undefined as any,
                    { body: '{"type":"payment_intent.succeeded"}' } as any,
                ),
            ).rejects.toThrow(BadRequestException);
        } finally {
            process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
        }
    });
});
