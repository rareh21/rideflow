import {
    BadRequestException,
    ForbiddenException,
    Inject,
    Injectable,
    Logger,
    NotFoundException,
    Optional,
    forwardRef,
} from "@nestjs/common";
import { PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import { RidesGateway } from "../rides/rides.gateway";

import { PrismaService } from "../prisma/prisma.service";
import type { PaymentProvider } from "./providers/payment-provider.interface";
import { PAYMENT_PROVIDER } from "./payment.constants";
import { isValidPaymentTransition } from "./payment-status";
import { AdminPaymentsQueryDto } from "./dto/admin-payments-query.dto";

export type SanitizedPayment = {
    id: string;
    rideId: string;
    userId: string;
    amount: number;
    tipAmount: number;
    totalAmount: number;
    currency: string;
    method: PaymentMethod;
    status: PaymentStatus;
    provider?: string | null;
    clientSecret?: string | null;
    failureReason?: string | null;
    createdAt: Date;
    updatedAt: Date;
};

@Injectable()
export class PaymentService {
    private readonly logger = new Logger(PaymentService.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject(PAYMENT_PROVIDER)
        private readonly paymentProvider: PaymentProvider,
        @Optional()
        @Inject(forwardRef(() => RidesGateway))
        private readonly ridesGateway?: RidesGateway,
    ) { }

    /**
     * Creates or returns an existing Payment record for a specific ride.
     * Amount is ALWAYS derived strictly from ride.estimatedFare (server-authoritative).
     * Client amounts are NEVER accepted or trusted.
     * Idempotent: If a Payment already exists for rideId, returns existing payment.
     */
    async createPaymentForRide(
        rideId: string,
        authenticatedUserId: string,
    ): Promise<SanitizedPayment> {
        const ride = await this.prisma.ride.findUnique({
            where: { id: rideId },
        });

        if (!ride) {
            throw new NotFoundException("Ride not found");
        }

        if (ride.riderId !== authenticatedUserId) {
            throw new ForbiddenException("You can only create a payment for your own ride");
        }

        // Idempotency check: if payment already exists for this ride, return it.
        const existingPayment = await this.prisma.payment.findUnique({
            where: { rideId },
        });

        if (existingPayment) {
            return this.sanitizePayment(existingPayment);
        }

        const method = ride.paymentMethod ?? PaymentMethod.UPI;
        const amount = Number(ride.estimatedFare);

        if (!amount || amount <= 0) {
            throw new BadRequestException("Ride does not have a valid estimated fare");
        }

        // 1. Handle CASH payments (no digital provider call)
        if (method === PaymentMethod.CASH) {
            const cashPayment = await this.prisma.payment.create({
                data: {
                    rideId: ride.id,
                    userId: authenticatedUserId,
                    amount: ride.estimatedFare,
                    currency: "INR",
                    method: PaymentMethod.CASH,
                    status: PaymentStatus.PENDING,
                    provider: null,
                    providerPaymentId: null,
                },
            });

            return this.sanitizePayment(cashPayment);
        }

        // 2. Handle Digital Payments (UPI / CARD via provider abstraction)
        const initialPayment = await this.prisma.payment.create({
            data: {
                rideId: ride.id,
                userId: authenticatedUserId,
                amount: ride.estimatedFare,
                currency: "INR",
                method,
                status: PaymentStatus.PENDING,
                provider: "mock",
            },
        });

        try {
            const providerResult = await this.paymentProvider.createPayment({
                paymentId: initialPayment.id,
                amount,
                currency: "INR",
                method,
            });

            const updatedPayment = await this.prisma.payment.update({
                where: { id: initialPayment.id },
                data: {
                    provider: providerResult.provider,
                    providerPaymentId: providerResult.providerPaymentId,
                    status: providerResult.status,
                    failureReason: providerResult.failureReason ?? null,
                },
            });

            return this.sanitizePayment(updatedPayment);
        } catch (err) {
            const failedPayment = await this.prisma.payment.update({
                where: { id: initialPayment.id },
                data: {
                    status: PaymentStatus.FAILED,
                    failureReason: err instanceof Error ? err.message : "Payment processing failed.",
                },
            });

            return this.sanitizePayment(failedPayment);
        }
    }

    /**
     * Retrieves sanitized payment details for a ride.
     * Ensures only the owning rider (or assigned driver) can view.
     * Sensitive provider fields (secrets/keys/tokens) are NEVER exposed.
     */
    async getPaymentForRide(
        rideId: string,
        authenticatedUserId: string,
    ): Promise<SanitizedPayment> {
        const payment = await this.prisma.payment.findUnique({
            where: { rideId },
            include: {
                ride: {
                    include: {
                        driver: true,
                    },
                },
            },
        });

        if (!payment) {
            throw new NotFoundException("Payment not found for this ride");
        }

        const isRider = payment.userId === authenticatedUserId;
        const isDriver = payment.ride?.driver?.userId === authenticatedUserId;

        if (!isRider && !isDriver) {
            throw new ForbiddenException("You are not authorized to view this payment");
        }

        return this.sanitizePayment(payment);
    }

    /**
     * Retrieves payment by payment ID. Protected by user ownership.
     */
    async getPaymentById(
        paymentId: string,
        authenticatedUserId: string,
    ): Promise<SanitizedPayment> {
        const payment = await this.prisma.payment.findUnique({
            where: { id: paymentId },
        });

        if (!payment) {
            throw new NotFoundException("Payment not found");
        }

        if (payment.userId !== authenticatedUserId) {
            throw new ForbiddenException("You are not authorized to view this payment");
        }

        return this.sanitizePayment(payment);
    }

    /**
     * Retrieves all payments for the authenticated rider.
     */
    async getMyPayments(
        authenticatedUserId: string,
    ): Promise<SanitizedPayment[]> {
        const payments = await this.prisma.payment.findMany({
            where: { userId: authenticatedUserId },
            orderBy: { createdAt: "desc" },
        });

        return payments.map((p) => this.sanitizePayment(p));
    }

    /**
     * Processes or retries a payment deterministically via payment provider.
     */
    async processPayment(
        paymentId: string,
        authenticatedUserId: string,
        simulateResult?: "success" | "failure",
    ): Promise<SanitizedPayment> {
        const payment = await this.prisma.payment.findUnique({
            where: { id: paymentId },
        });

        if (!payment) {
            throw new NotFoundException("Payment not found");
        }

        if (payment.userId !== authenticatedUserId) {
            throw new ForbiddenException("You are not authorized to modify this payment");
        }

        if (payment.method === PaymentMethod.CASH) {
            throw new BadRequestException("CASH payments cannot be processed online");
        }

        if (payment.status === PaymentStatus.SUCCEEDED) {
            return this.sanitizePayment(payment);
        }

        if (!isValidPaymentTransition(payment.status, PaymentStatus.PROCESSING)) {
            throw new BadRequestException(`Cannot process payment in ${payment.status} status`);
        }

        // Set to PROCESSING
        await this.prisma.payment.update({
            where: { id: paymentId },
            data: { status: PaymentStatus.PROCESSING },
        });

        const providerResult = await this.paymentProvider.processPayment(
            paymentId,
            simulateResult,
        );

        if (!isValidPaymentTransition(PaymentStatus.PROCESSING, providerResult.status)) {
            throw new BadRequestException(`Invalid status transition to ${providerResult.status}`);
        }

        const updated = await this.prisma.payment.update({
            where: { id: paymentId },
            data: {
                status: providerResult.status,
                providerPaymentId: providerResult.providerPaymentId,
                failureReason: providerResult.failureReason ?? null,
            },
        });

        return this.sanitizePayment(updated);
    }

    /**
     * Adds an in-app tip to a completed ride payment.
     * Only the owning rider can add a tip.
     * Ride must be COMPLETED and payment must be SUCCEEDED.
     * Emits real-time notification to the driver.
     */
    async addTipForRide(
        rideId: string,
        authenticatedUserId: string,
        tipAmount: number,
    ): Promise<SanitizedPayment> {
        if (!tipAmount || tipAmount <= 0) {
            throw new BadRequestException("Tip amount must be greater than zero");
        }

        const ride = await this.prisma.ride.findUnique({
            where: { id: rideId },
            include: {
                driver: {
                    include: {
                        user: true,
                    },
                },
            },
        });

        if (!ride) {
            throw new NotFoundException("Ride not found");
        }

        if (ride.riderId !== authenticatedUserId) {
            throw new ForbiddenException("You can only add a tip for your own ride");
        }

        if (ride.status !== "COMPLETED") {
            throw new BadRequestException("Tip can only be added to completed rides");
        }

        const payment = await this.prisma.payment.findUnique({
            where: { rideId },
        });

        if (!payment) {
            throw new NotFoundException("Payment record not found for this ride");
        }

        if (payment.status !== PaymentStatus.SUCCEEDED) {
            throw new BadRequestException("Payment must be completed before adding a tip");
        }

        const currentTip = Number(payment.tipAmount ?? 0);
        const newTip = Number((currentTip + tipAmount).toFixed(2));

        const updatedPayment = await this.prisma.payment.update({
            where: { rideId },
            data: {
                tipAmount: new Prisma.Decimal(newTip),
            },
        });

        const sanitized = this.sanitizePayment(updatedPayment);

        if (this.ridesGateway) {
            if (ride.driver?.user?.id) {
                this.ridesGateway.emitToUser(
                    ride.driver.user.id,
                    "payment:tip_received",
                    {
                        rideId: ride.id,
                        tipAmount,
                        totalTipAmount: newTip,
                        totalFareWithTip: sanitized.totalAmount,
                        currency: payment.currency,
                    },
                );
            }
            this.ridesGateway.emitToUser(
                authenticatedUserId,
                "payment:updated",
                sanitized,
            );
        }

        return sanitized;
    }

    /**
     * Creates or retrieves a Stripe PaymentIntent for a ride.
     * Returns clientSecret for client-side confirmation via Stripe Elements / Apple Pay.
     */
    async createPaymentIntent(
        rideId: string,
        authenticatedUserId: string,
    ): Promise<SanitizedPayment & { clientSecret?: string }> {
        const ride = await this.prisma.ride.findUnique({
            where: { id: rideId },
        });

        if (!ride) {
            throw new NotFoundException("Ride not found");
        }

        if (ride.riderId !== authenticatedUserId) {
            throw new ForbiddenException("You can only create payment intent for your own ride");
        }

        const amount = Number(ride.estimatedFare);
        if (!amount || amount <= 0) {
            throw new BadRequestException("Ride does not have a valid estimated fare");
        }

        let payment = await this.prisma.payment.findUnique({
            where: { rideId },
        });

        if (!payment) {
            payment = await this.prisma.payment.create({
                data: {
                    rideId: ride.id,
                    userId: authenticatedUserId,
                    amount: ride.estimatedFare,
                    currency: "INR",
                    method: ride.paymentMethod ?? PaymentMethod.CARD,
                    status: PaymentStatus.PENDING,
                    provider: this.paymentProvider.providerName,
                },
            });
        }

        const providerResult = await this.paymentProvider.createPayment({
            paymentId: payment.id,
            amount,
            currency: "INR",
            method: payment.method,
            metadata: {
                rideId: ride.id,
                userId: authenticatedUserId,
            },
        });

        const updated = await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
                provider: providerResult.provider,
                providerPaymentId: providerResult.providerPaymentId,
                status: providerResult.status,
                failureReason: providerResult.failureReason ?? null,
            },
        });

        return {
            ...this.sanitizePayment(updated),
            clientSecret: providerResult.clientSecret,
        };
    }

    /**
     * Reconciles a successful Stripe payment from a webhook event.
     */
    async handleWebhookPaymentSucceeded(providerPaymentId: string): Promise<SanitizedPayment | null> {
        const payment = await this.prisma.payment.findFirst({
            where: { providerPaymentId },
        });

        if (!payment) {
            this.logger.warn(`No payment found for providerPaymentId ${providerPaymentId}`);
            return null;
        }

        if (payment.status === PaymentStatus.SUCCEEDED) {
            return this.sanitizePayment(payment);
        }

        const updated = await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
                status: PaymentStatus.SUCCEEDED,
                failureReason: null,
            },
        });

        const sanitized = this.sanitizePayment(updated);

        if (this.ridesGateway) {
            this.ridesGateway.emitToUser(
                payment.userId,
                "payment:updated",
                sanitized,
            );
        }

        return sanitized;
    }

    /**
     * Reconciles a failed Stripe payment from a webhook event.
     */
    async handleWebhookPaymentFailed(
        providerPaymentId: string,
        failureReason?: string,
    ): Promise<SanitizedPayment | null> {
        const payment = await this.prisma.payment.findFirst({
            where: { providerPaymentId },
        });

        if (!payment) {
            this.logger.warn(`No payment found for providerPaymentId ${providerPaymentId}`);
            return null;
        }

        const updated = await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
                status: PaymentStatus.FAILED,
                failureReason: failureReason ?? "Payment failed on Stripe",
            },
        });

        const sanitized = this.sanitizePayment(updated);

        if (this.ridesGateway) {
            this.ridesGateway.emitToUser(
                payment.userId,
                "payment:updated",
                sanitized,
            );
        }

        return sanitized;
    }

    /**
     * Captures a pre-authorized PaymentIntent (e.g. Stripe manual capture) when a ride completes.
     * Safe no-op if no pre-authorized payment exists or provider does not implement capturePayment.
     */
    async capturePaymentForRide(rideId: string): Promise<SanitizedPayment | null> {
        const payment = await this.prisma.payment.findUnique({
            where: { rideId },
        });

        if (
            !payment ||
            payment.status !== PaymentStatus.PROCESSING ||
            !payment.providerPaymentId ||
            !this.paymentProvider.capturePayment
        ) {
            return null;
        }

        const result = await this.paymentProvider.capturePayment(
            payment.providerPaymentId,
            Number(payment.amount),
        );

        const updated = await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
                status: result.status,
                failureReason: result.failureReason ?? null,
            },
        });

        const sanitized = this.sanitizePayment(updated);

        if (this.ridesGateway) {
            this.ridesGateway.emitToUser(payment.userId, "payment:updated", sanitized);
        }

        return sanitized;
    }

    /**
     * Cancels a pre-authorized (uncaptured) PaymentIntent when a ride is cancelled.
     * Safe no-op if payment is already captured/cancelled/failed or no providerPaymentId exists.
     */
    async cancelPreauthForRide(
        rideId: string,
        reason?: string,
    ): Promise<SanitizedPayment | null> {
        const payment = await this.prisma.payment.findUnique({
            where: { rideId },
        });

        if (
            !payment ||
            (payment.status !== PaymentStatus.PROCESSING && payment.status !== PaymentStatus.PENDING) ||
            !payment.providerPaymentId ||
            !this.paymentProvider.cancelPayment
        ) {
            return null;
        }

        const result = await this.paymentProvider.cancelPayment(
            payment.providerPaymentId,
            reason,
        );

        const updated = await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
                status: result.status,
                failureReason: result.failureReason ?? null,
            },
        });

        const sanitized = this.sanitizePayment(updated);

        if (this.ridesGateway) {
            this.ridesGateway.emitToUser(payment.userId, "payment:updated", sanitized);
        }

        return sanitized;
    }

    /**
     * Reconciles a pre-authorized Stripe PaymentIntent ready for manual capture.
     */
    async handleWebhookAmountCapturableUpdated(
        providerPaymentId: string,
    ): Promise<SanitizedPayment | null> {
        const payment = await this.prisma.payment.findFirst({
            where: { providerPaymentId },
        });

        if (!payment) {
            this.logger.warn(`No payment found for providerPaymentId ${providerPaymentId}`);
            return null;
        }

        if (payment.status === PaymentStatus.SUCCEEDED || payment.status === PaymentStatus.PROCESSING) {
            return this.sanitizePayment(payment);
        }

        const updated = await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
                status: PaymentStatus.PROCESSING,
                failureReason: null,
            },
        });

        const sanitized = this.sanitizePayment(updated);

        if (this.ridesGateway) {
            this.ridesGateway.emitToUser(payment.userId, "payment:updated", sanitized);
        }

        return sanitized;
    }

    /**
     * Reconciles a cancelled Stripe PaymentIntent from a webhook event.
     */
    async handleWebhookPaymentCanceled(
        providerPaymentId: string,
    ): Promise<SanitizedPayment | null> {
        const payment = await this.prisma.payment.findFirst({
            where: { providerPaymentId },
        });

        if (!payment) {
            this.logger.warn(`No payment found for providerPaymentId ${providerPaymentId}`);
            return null;
        }

        if (payment.status === PaymentStatus.CANCELLED) {
            return this.sanitizePayment(payment);
        }

        const updated = await this.prisma.payment.update({
            where: { id: payment.id },
            data: {
                status: PaymentStatus.CANCELLED,
                failureReason: null,
            },
        });

        const sanitized = this.sanitizePayment(updated);

        if (this.ridesGateway) {
            this.ridesGateway.emitToUser(payment.userId, "payment:updated", sanitized);
        }

        return sanitized;
    }

    /**
     * Reconciles a refunded Stripe charge from a webhook event.
     */
    async handleWebhookChargeRefunded(
        providerPaymentId: string,
    ): Promise<void> {
        const payment = await this.prisma.payment.findFirst({
            where: { providerPaymentId },
            include: { refund: true },
        });

        if (!payment?.refund) {
            this.logger.warn(`No refund record found for providerPaymentId ${providerPaymentId}`);
            return;
        }

        if (payment.refund.status === "SUCCEEDED") {
            return;
        }

        const updatedRefund = await this.prisma.refund.update({
            where: { id: payment.refund.id },
            data: {
                status: "SUCCEEDED",
                failureReason: null,
                completedAt: new Date(),
            },
        });

        if (this.ridesGateway) {
            this.ridesGateway.emitToUser(payment.userId, "refund.updated", {
                id: updatedRefund.id,
                rideId: updatedRefund.rideId,
                paymentId: updatedRefund.paymentId,
                userId: updatedRefund.userId,
                amount: Number(updatedRefund.amount),
                currency: updatedRefund.currency,
                status: updatedRefund.status,
                reason: updatedRefund.reason ?? null,
                failureReason: null,
                createdAt: updatedRefund.createdAt,
                updatedAt: updatedRefund.updatedAt,
                completedAt: updatedRefund.completedAt ?? null,
            });
        }
    }

    async listPaymentsForAdmin(query: AdminPaymentsQueryDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 10;
        const skip = (page - 1) * limit;
        const search = query.search?.trim();

        const where: Prisma.PaymentWhereInput = {
            ...(query.status ? { status: query.status } : {}),
            ...(query.method ? { method: query.method } : {}),
            ...(search
                ? {
                    OR: [
                        { id: { contains: search, mode: "insensitive" } },
                        { rideId: { contains: search, mode: "insensitive" } },
                        { user: { name: { contains: search, mode: "insensitive" } } },
                        { user: { email: { contains: search, mode: "insensitive" } } },
                    ],
                }
                : {}),
        };

        const [total, items, aggregates] = await Promise.all([
            this.prisma.payment.count({ where }),
            this.prisma.payment.findMany({
                where,
                skip,
                take: limit,
                orderBy: [
                    { createdAt: "desc" },
                    { id: "desc" },
                ],
                include: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                        },
                    },
                    ride: {
                        select: {
                            id: true,
                            status: true,
                            rideType: true,
                            estimatedFare: true,
                        },
                    },
                    refund: {
                        select: {
                            id: true,
                            amount: true,
                            currency: true,
                            status: true,
                            reason: true,
                        },
                    },
                },
            }),
            this.prisma.payment.aggregate({
                where,
                _sum: {
                    amount: true,
                    tipAmount: true,
                },
            }),
        ]);

        const totalPages = Math.ceil(total / limit) || 1;
        const totalFareAmount = Number(aggregates._sum.amount ?? 0);
        const totalTipAmount = Number(aggregates._sum.tipAmount ?? 0);

        return {
            items: items.map((payment) => ({
                ...this.sanitizePayment(payment),
                user: payment.user,
                ride: {
                    ...payment.ride,
                    estimatedFare: Number(payment.ride.estimatedFare),
                },
                refund: payment.refund
                    ? {
                        ...payment.refund,
                        amount: Number(payment.refund.amount),
                    }
                    : null,
            })),
            summary: {
                totalPayments: total,
                totalFareAmount: Number(totalFareAmount.toFixed(2)),
                totalTipAmount: Number(totalTipAmount.toFixed(2)),
                totalVolume: Number((totalFareAmount + totalTipAmount).toFixed(2)),
            },
            meta: {
                total,
                page,
                limit,
                totalPages,
                hasPreviousPage: page > 1,
                hasNextPage: page < totalPages,
            },
        };
    }

    private sanitizePayment(payment: {
        id: string;
        rideId: string;
        userId: string;
        amount: unknown;
        tipAmount?: unknown;
        currency: string;
        method: PaymentMethod;
        status: PaymentStatus;
        provider?: string | null;
        failureReason?: string | null;
        createdAt: Date;
        updatedAt: Date;
    }): SanitizedPayment {
        const amount = Number(payment.amount);
        const tipAmount = Number(payment.tipAmount ?? 0);
        return {
            id: payment.id,
            rideId: payment.rideId,
            userId: payment.userId,
            amount,
            tipAmount,
            totalAmount: Number((amount + tipAmount).toFixed(2)),
            currency: payment.currency,
            method: payment.method,
            status: payment.status,
            provider: payment.provider ?? null,
            failureReason: payment.failureReason ?? null,
            createdAt: payment.createdAt,
            updatedAt: payment.updatedAt,
        };
    }
}
