import {
    BadRequestException,
    Controller,
    Headers,
    HttpCode,
    HttpStatus,
    Logger,
    Post,
    Req,
} from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import type { Request } from "express";
import { StripePaymentProvider } from "./providers/stripe-payment.provider";
import { PaymentService } from "./payment.service";

@SkipThrottle()
@Controller("payments/webhook")
export class StripeWebhookController {
    private readonly logger = new Logger(StripeWebhookController.name);

    constructor(
        private readonly stripeProvider: StripePaymentProvider,
        private readonly paymentService: PaymentService,
    ) {}

    @Post("stripe")
    @HttpCode(HttpStatus.OK)
    async handleStripeWebhook(
        @Headers("stripe-signature") signature: string,
        @Req() req: Request,
    ) {
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        let event: any;

        // If webhook secret and configured Stripe are present, verify cryptographic signature
        if (webhookSecret && this.stripeProvider.isConfigured) {
            if (!signature) {
                throw new BadRequestException("Missing stripe-signature header");
            }
            try {
                const rawBody = (req as any).rawBody || req.body;
                event = this.stripeProvider.constructEvent(
                    rawBody,
                    signature,
                    webhookSecret,
                );
            } catch (err) {
                this.logger.error("Stripe webhook signature verification failed", err);
                throw new BadRequestException("Invalid Stripe signature");
            }
        } else {
            // Development / Test mode fallback
            event = req.body;
        }

        if (!event || !event.type) {
            throw new BadRequestException("Invalid webhook payload");
        }

        this.logger.log(`Processing Stripe webhook event: ${event.type}`);

        switch (event.type) {
            case "payment_intent.succeeded": {
                const paymentIntent = event.data?.object;
                if (paymentIntent?.id) {
                    await this.paymentService.handleWebhookPaymentSucceeded(paymentIntent.id);
                }
                break;
            }

            case "payment_intent.payment_failed": {
                const paymentIntent = event.data?.object;
                if (paymentIntent?.id) {
                    const reason = paymentIntent.last_payment_error?.message;
                    await this.paymentService.handleWebhookPaymentFailed(paymentIntent.id, reason);
                }
                break;
            }

            case "payment_intent.amount_capturable_updated": {
                const paymentIntent = event.data?.object;
                if (paymentIntent?.id) {
                    await this.paymentService.handleWebhookAmountCapturableUpdated(paymentIntent.id);
                }
                break;
            }

            case "payment_intent.canceled": {
                const paymentIntent = event.data?.object;
                if (paymentIntent?.id) {
                    await this.paymentService.handleWebhookPaymentCanceled(paymentIntent.id);
                }
                break;
            }

            case "charge.refunded": {
                const charge = event.data?.object;
                const paymentIntentId =
                    typeof charge?.payment_intent === "string"
                        ? charge.payment_intent
                        : charge?.payment_intent?.id;
                if (paymentIntentId) {
                    await this.paymentService.handleWebhookChargeRefunded(paymentIntentId);
                }
                break;
            }

            default:
                this.logger.log(`Unhandled Stripe event type: ${event.type}`);
        }

        return { received: true };
    }
}
