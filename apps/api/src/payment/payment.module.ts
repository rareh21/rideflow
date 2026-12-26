import { Module, forwardRef } from "@nestjs/common";

import { PaymentController } from "./payment.controller";
import { StripeWebhookController } from "./stripe-webhook.controller";
import { PaymentService } from "./payment.service";
import { RefundService } from "./refund.service";
import { MockPaymentProvider } from "./providers/mock-payment.provider";
import { StripePaymentProvider } from "./providers/stripe-payment.provider";
import { PAYMENT_PROVIDER } from "./payment.constants";
import { PrismaModule } from "../prisma/prisma.module";
import { RidesModule } from "../rides/rides.module";

@Module({
    imports: [
        PrismaModule,
        forwardRef(() => RidesModule),
    ],
    controllers: [
        PaymentController,
        StripeWebhookController,
    ],
    providers: [
        PaymentService,
        RefundService,
        MockPaymentProvider,
        StripePaymentProvider,
        {
            provide: PAYMENT_PROVIDER,
            useFactory: (stripe: StripePaymentProvider, mock: MockPaymentProvider) => {
                return process.env.STRIPE_SECRET_KEY ? stripe : mock;
            },
            inject: [StripePaymentProvider, MockPaymentProvider],
        },
    ],
    exports: [
        PaymentService,
        RefundService,
        PAYMENT_PROVIDER,
        StripePaymentProvider,
    ],
})
export class PaymentModule { }
