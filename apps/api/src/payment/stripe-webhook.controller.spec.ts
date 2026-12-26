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
