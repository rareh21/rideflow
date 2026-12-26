import {
    ConflictException,
    Injectable,
    NotFoundException,
    BadRequestException,
} from "@nestjs/common";

import * as bcrypt from "bcrypt";

import { PrismaService } from "../prisma/prisma.service";
import { CreateDriverDto } from "./dto/create-driver.dto";
import { CreateDriverApplicationDto } from "./dto/create-driver-application.dto";
import { ReviewDriverApplicationDto } from "./dto/review-driver-application.dto";
import { DriverStatus, UserRole } from "@prisma/client";

@Injectable()
export class DriversService {
    constructor(
        private readonly prisma: PrismaService,
    ) { }

    async create(dto: CreateDriverDto) {
        const existingUser =
            await this.prisma.user.findUnique({
                where: {
                    email: dto.email,
                },
            });

        if (existingUser) {
            throw new ConflictException(
                "Email already registered",
            );
        }

        const existingLicense =
            await this.prisma.driver.findUnique({
                where: {
                    licenseNumber: dto.licenseNumber,
                },
            });

        if (existingLicense) {
            throw new ConflictException(
                "License number already registered",
            );
        }

        const passwordHash =
            await bcrypt.hash(dto.password, 12);

        return this.prisma.$transaction(
            async (tx) => {
                const user = await tx.user.create({
                    data: {
                        name: dto.name,
                        email: dto.email,
                        passwordHash,
                        role: "DRIVER",
                    },
                });

                const driver = await tx.driver.create({
                    data: {
                        userId: user.id,
                        licenseNumber:
                            dto.licenseNumber,
                        status: "OFFLINE",
                    },
                });

                return {
                    id: driver.id,
                    userId: user.id,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    licenseNumber:
                        driver.licenseNumber,
                    status: driver.status,
                };
            },
        );
    }
    async apply(
        userId: string,
        dto: CreateDriverApplicationDto,
    ) {
        const user = await this.prisma.user.findUnique({
            where: {
                id: userId,
            },
            select: {
                id: true,
                role: true,
                driver: {
                    select: {
                        id: true,
                    },
                },
                driverApplication: {
                    select: {
                        id: true,
                        status: true,
                    },
                },
            },
        });

        if (!user) {
            throw new NotFoundException("User not found");
        }

        if (user.driver) {
            throw new ConflictException(
                "User is already a driver",
            );
        }

        if (
            user.driverApplication &&
            user.driverApplication.status !== "REJECTED"
        ) {
            throw new ConflictException(
                `Driver application already exists with status ${user.driverApplication.status}`,
            );
        }

        if (user.driverApplication?.status === "REJECTED") {
            return this.prisma.driverApplication.update({
                where: {
                    id: user.driverApplication.id,
                },
                data: {
                    status: "PENDING",
                    licenseNumber: dto.licenseNumber,
                    rejectionReason: null,
                    reviewedAt: null,
                    reviewedById: null,
                },
            });
        }

        return this.prisma.driverApplication.create({
            data: {
                userId,
                licenseNumber: dto.licenseNumber,
            },
        });
    }

    async getApplication(userId: string) {
        const application =
            await this.prisma.driverApplication.findUnique({
                where: {
                    userId,
                },
                select: {
                    id: true,
                    status: true,
                    licenseNumber: true,
                    rejectionReason: true,
                    reviewedAt: true,
                    createdAt: true,
                    updatedAt: true,
                },
            });

        if (!application) {
            throw new NotFoundException(
                "Driver application not found",
            );
        }

        return application;
    }

    async getApplications() {
        return this.prisma.driverApplication.findMany({
            orderBy: {
                createdAt: "desc",
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                        createdAt: true,
                    },
                },
            },
        });
    }

    async getApplicationById(id: string) {
        const application =
            await this.prisma.driverApplication.findUnique({
                where: {
                    id,
                },
                include: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            role: true,
                            createdAt: true,
                        },
                    },
                },
            });

        if (!application) {
            throw new NotFoundException(
                "Driver application not found",
            );
        }

        return application;
    }

    async reviewApplication(
        applicationId: string,
        adminId: string,
        dto: ReviewDriverApplicationDto,
    ) {
        const application =
            await this.prisma.driverApplication.findUnique({
                where: {
                    id: applicationId,
                },
                include: {
                    user: true,
                },
            });

        if (!application) {
            throw new NotFoundException(
                "Driver application not found",
            );
        }

        if (application.status !== "PENDING") {
            throw new BadRequestException(
                "This driver application has already been reviewed",
            );
        }

        if (
            dto.status === "REJECTED" &&
            !dto.rejectionReason?.trim()
        ) {
            throw new BadRequestException(
                "Rejection reason is required",
            );
        }

        return this.prisma.$transaction(async (tx) => {
            if (dto.status === "APPROVED") {
                const driver = await tx.driver.create({
                    data: {
                        userId: application.userId,
                        licenseNumber: application.licenseNumber,
                        status: "OFFLINE",
                    },
                });

                await tx.user.update({
                    where: {
                        id: application.userId,
                    },
                    data: {
                        role: UserRole.DRIVER,
                    },
                });

                return tx.driverApplication.update({
                    where: {
                        id: application.id,
                    },
                    data: {
                        status: "APPROVED",
                        reviewedAt: new Date(),
                        reviewedById: adminId,
                        rejectionReason: null,
                    },
                    include: {
                        user: {
                            select: {
                                id: true,
                                name: true,
                                email: true,
                                role: true,
                            },
                        },
                    },
                });
            }

            return tx.driverApplication.update({
                where: {
                    id: application.id,
                },
                data: {
                    status: "REJECTED",
                    rejectionReason: dto.rejectionReason!.trim(),
                    reviewedAt: new Date(),
                    reviewedById: adminId,
                },
                include: {
                    user: {
                        select: {
                            id: true,
                            name: true,
                            email: true,
                            role: true,
                        },
                    },
                },
            });
        });
    }

    async getMyDriver(userId: string) {
        const driver = await this.prisma.driver.findUnique({
            where: {
                userId,
            },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        role: true,
                        createdAt: true,
                    },
                },
                vehicle: true,
            },
        });

        if (!driver) {
            throw new NotFoundException(
                "Driver profile not found",
            );
        }

        return {
            id: driver.id,
            userId: driver.userId,
            licenseNumber: driver.licenseNumber,
            status: driver.status,
            createdAt: driver.createdAt,
            updatedAt: driver.updatedAt,
            user: driver.user,
            vehicle: driver.vehicle,
        };
    }

    async getMyStatus(userId: string) {
        const driver = await this.prisma.driver.findUnique({
            where: {
                userId,
            },
            select: {
                id: true,
                status: true,
                updatedAt: true,
            },
        });

        if (!driver) {
            throw new NotFoundException(
                "Driver profile not found",
            );
        }

        return driver;
    }

    async updateStatus(
        userId: string,
        requestedStatus: DriverStatus,
    ) {
        const driver = await this.prisma.driver.findUnique({
            where: {
                userId,
            },
        });

        if (!driver) {
            throw new NotFoundException(
                "Driver profile not found",
            );
        }

        if (driver.status === requestedStatus) {
            return {
                id: driver.id,
                status: driver.status,
                updatedAt: driver.updatedAt,
            };
        }

        const allowedTransitions: Record<
            DriverStatus,
            DriverStatus[]
        > = {
            OFFLINE: [
                DriverStatus.AVAILABLE,
            ],
            AVAILABLE: [
                DriverStatus.OFFLINE,
                DriverStatus.BUSY,
            ],
            BUSY: [
                DriverStatus.AVAILABLE,
            ],
        };

        if (
            !allowedTransitions[driver.status].includes(
                requestedStatus,
            )
        ) {
            throw new BadRequestException(
                `Invalid driver status transition: ${driver.status} → ${requestedStatus}`,
            );
        }

        return this.prisma.driver.update({
            where: {
                id: driver.id,
            },
            data: {
                status: requestedStatus,
            },
            select: {
                id: true,
                status: true,
                updatedAt: true,
            },
        });
    }

    async updateStatusByAdmin(
        driverId: string,
        requestedStatus: DriverStatus,
    ) {
        if (requestedStatus === DriverStatus.BUSY) {
            throw new BadRequestException(
                "Admins cannot manually set a driver to BUSY.",
            );
        }

        const driver = await this.prisma.driver.findUnique({
            where: { id: driverId },
        });

        if (!driver) {
            throw new NotFoundException("Driver not found");
        }

        if (driver.status === requestedStatus) {
            return {
                id: driver.id,
                status: driver.status,
                updatedAt: driver.updatedAt,
            };
        }

        if (driver.status === DriverStatus.BUSY) {
            throw new BadRequestException(
                "Cannot change status while driver has an active ride. Cancel or complete the ride first.",
            );
        }

        return this.prisma.driver.update({
            where: { id: driver.id },
            data: { status: requestedStatus },
            select: {
                id: true,
                status: true,
                updatedAt: true,
            },
        });
    }

    async getMyEarnings(userId: string) {
        const driver = await this.prisma.driver.findUnique({
            where: { userId },
            select: { id: true },
        });

        if (!driver) {
            throw new NotFoundException("Driver profile not found");
        }

        const completedRides = await this.prisma.ride.findMany({
            where: {
                driverId: driver.id,
                status: "COMPLETED",
            },
            orderBy: [
                { completedAt: "desc" },
                { updatedAt: "desc" },
            ],
            select: {
                id: true,
                rideType: true,
                estimatedFare: true,
                estimatedDistanceKm: true,
                estimatedDurationMinutes: true,
                paymentMethod: true,
                completedAt: true,
                updatedAt: true,
                pickupLocation: {
                    select: { label: true },
                },
                destinationLocation: {
                    select: { label: true },
                },
                payment: {
                    select: {
                        amount: true,
                        tipAmount: true,
                        currency: true,
                        method: true,
                        status: true,
                    },
                },
            },
        });

        const now = new Date();
        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);

        const sevenDaysAgo = new Date(now);
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        sevenDaysAgo.setHours(0, 0, 0, 0);

        let totalFares = 0;
        let totalTips = 0;
        let todayEarnings = 0;
        let todayTrips = 0;
        let weekEarnings = 0;
        let weekTrips = 0;

        const paymentBreakdown = {
            UPI: 0,
            CARD: 0,
            CASH: 0,
        };

        const trips = completedRides.map((ride) => {
            const fare = Number(ride.payment?.amount ?? ride.estimatedFare ?? 0);
            const tip = Number(ride.payment?.tipAmount ?? 0);
            const total = roundCurrency(fare + tip);
            const completedDate = ride.completedAt ?? ride.updatedAt;
            const method = (ride.payment?.method ?? ride.paymentMethod ?? "UPI") as "UPI" | "CARD" | "CASH";

            totalFares += fare;
            totalTips += tip;
            paymentBreakdown[method] = roundCurrency(paymentBreakdown[method] + total);

            if (completedDate >= startOfToday) {
                todayEarnings += total;
                todayTrips += 1;
            }
            if (completedDate >= sevenDaysAgo) {
                weekEarnings += total;
                weekTrips += 1;
            }

            return {
                rideId: ride.id,
                rideType: ride.rideType,
                pickupLabel: ride.pickupLocation.label,
                destinationLabel: ride.destinationLocation.label,
                distanceKm: Number(ride.estimatedDistanceKm),
                durationMinutes: ride.estimatedDurationMinutes,
                fare: roundCurrency(fare),
                tipAmount: roundCurrency(tip),
                total,
                paymentMethod: method,
                paymentStatus: ride.payment?.status ?? "SUCCEEDED",
                completedAt: completedDate,
            };
        });

        const totalTrips = trips.length;
        const roundedFares = roundCurrency(totalFares);
        const roundedTips = roundCurrency(totalTips);
        const totalEarnings = roundCurrency(roundedFares + roundedTips);

        return {
            currency: "INR" as const,
            totalTrips,
            totalFares: roundedFares,
            totalTips: roundedTips,
            totalEarnings,
            todayTrips,
            todayEarnings: roundCurrency(todayEarnings),
            weekTrips,
            weekEarnings: roundCurrency(weekEarnings),
            averagePerTrip: totalTrips > 0 ? roundCurrency(totalEarnings / totalTrips) : 0,
            paymentBreakdown,
            recentTrips: trips.slice(0, 20),
        };
    }
}

function roundCurrency(value: number): number {
    return Math.round(value * 100) / 100;
}