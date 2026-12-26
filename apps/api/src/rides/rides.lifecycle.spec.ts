import { Test, TestingModule } from "@nestjs/testing";
import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
} from "@nestjs/common";
import { RideStatus, RideType, UserRole } from "@prisma/client";

import { canTransitionRideStatus } from "./ride-status";
import { RidesService } from "./rides.service";
import { PrismaService } from "../prisma/prisma.service";
import { RidesGateway } from "./rides.gateway";
import { RideTimeoutService } from "./ride-timeout.service";
import { RoutingService } from "./routing/routing.service";
import { RefundService } from "../payment/refund.service";

describe("Ride status state machine", () => {
    it.each<[RideStatus, RideStatus]>([
        [RideStatus.REQUESTED, RideStatus.SEARCHING_DRIVER],
        [RideStatus.REQUESTED, RideStatus.CANCELLED],
        [RideStatus.SEARCHING_DRIVER, RideStatus.DRIVER_ASSIGNED],
        [RideStatus.SEARCHING_DRIVER, RideStatus.CANCELLED],
        [RideStatus.DRIVER_ASSIGNED, RideStatus.DRIVER_ARRIVING],
        [RideStatus.DRIVER_ASSIGNED, RideStatus.DRIVER_ARRIVED],
        [RideStatus.DRIVER_ASSIGNED, RideStatus.CANCELLED],
        [RideStatus.DRIVER_ARRIVING, RideStatus.DRIVER_ARRIVED],
        [RideStatus.DRIVER_ARRIVING, RideStatus.IN_PROGRESS],
        [RideStatus.DRIVER_ARRIVING, RideStatus.CANCELLED],
        [RideStatus.DRIVER_ARRIVED, RideStatus.IN_PROGRESS],
        [RideStatus.DRIVER_ARRIVED, RideStatus.CANCELLED],
        [RideStatus.IN_PROGRESS, RideStatus.COMPLETED],
    ])("allows %s -> %s", (from, to) => {
        expect(canTransitionRideStatus(from, to)).toBe(true);
    });

    it.each<[RideStatus, RideStatus]>([
        [RideStatus.REQUESTED, RideStatus.COMPLETED],
        [RideStatus.SEARCHING_DRIVER, RideStatus.IN_PROGRESS],
        [RideStatus.DRIVER_ASSIGNED, RideStatus.COMPLETED],
        [RideStatus.IN_PROGRESS, RideStatus.CANCELLED],
        [RideStatus.IN_PROGRESS, RideStatus.DRIVER_ARRIVED],
        [RideStatus.COMPLETED, RideStatus.CANCELLED],
        [RideStatus.COMPLETED, RideStatus.IN_PROGRESS],
        [RideStatus.CANCELLED, RideStatus.SEARCHING_DRIVER],
        [RideStatus.CANCELLED, RideStatus.DRIVER_ASSIGNED],
    ])("denies %s -> %s", (from, to) => {
        expect(canTransitionRideStatus(from, to)).toBe(false);
    });
});

describe("RidesService — Authorization & Concurrent Claims (RF-001)", () => {
    let service: RidesService;
    let prisma: {
        driver: { findUnique: jest.Mock; updateMany: jest.Mock };
        ride: { findUnique: jest.Mock; updateMany: jest.Mock; update: jest.Mock };
        $transaction: jest.Mock;
    };

    beforeEach(async () => {
        prisma = {
            driver: {
                findUnique: jest.fn(),
                updateMany: jest.fn(),
            },
            ride: {
                findUnique: jest.fn(),
                updateMany: jest.fn(),
                update: jest.fn(),
            },
            $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) => cb(prisma)),
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                RidesService,
                { provide: PrismaService, useValue: prisma },
                {
                    provide: RidesGateway,
                    useValue: {
                        emitRideUpdated: jest.fn(),
                        emitRideCancelled: jest.fn(),
                        emitRideRequestRemoved: jest.fn(),
                    },
                },
                {
                    provide: RideTimeoutService,
                    useValue: { cancelTimer: jest.fn(), scheduleTimeout: jest.fn() },
                },
                { provide: RoutingService, useValue: {} },
                {
                    provide: RefundService,
                    useValue: {
                        createRefundForRide: jest.fn(),
                        processRefundJob: jest.fn(),
                    },
                },
            ],
        }).compile();

        service = module.get<RidesService>(RidesService);
    });

    describe("findById visibility & OTP masking", () => {
        const baseRide = {
            id: "ride-1",
            riderId: "rider-1",
            driverId: "driver-1",
            status: RideStatus.DRIVER_ASSIGNED,
            pickupOtp: "4821",
            driver: { id: "driver-1", userId: "driver-user-1", status: "BUSY" },
        };

        it("shows pickupOtp to the owning rider", async () => {
            prisma.ride.findUnique.mockResolvedValue(baseRide);
            const ride = await service.findById("ride-1", "rider-1", UserRole.RIDER);
            expect(ride.pickupOtp).toBe("4821");
        });

        it("masks pickupOtp from the assigned driver", async () => {
            prisma.ride.findUnique.mockResolvedValue(baseRide);
            const ride = await service.findById("ride-1", "driver-user-1", UserRole.DRIVER);
            expect(ride.pickupOtp).toBeNull();
        });

        it("masks pickupOtp from admin", async () => {
            prisma.ride.findUnique.mockResolvedValue(baseRide);
            const ride = await service.findById("ride-1", "admin-1", UserRole.ADMIN);
            expect(ride.pickupOtp).toBeNull();
        });

        it("forbids unrelated users from viewing a ride", async () => {
            prisma.ride.findUnique.mockResolvedValue(baseRide);
            await expect(
                service.findById("ride-1", "stranger-1", UserRole.RIDER),
            ).rejects.toThrow(ForbiddenException);
        });

        it("throws NotFoundException when ride does not exist", async () => {
            prisma.ride.findUnique.mockResolvedValue(null);
            await expect(
                service.findById("missing", "rider-1", UserRole.RIDER),
            ).rejects.toThrow(NotFoundException);
        });
    });

    describe("updateStatus role guards", () => {
        it("prevents rider from advancing an assigned ride", async () => {
            prisma.ride.findUnique.mockResolvedValue({
                id: "ride-1",
                riderId: "rider-1",
                driverId: "driver-1",
                status: RideStatus.DRIVER_ASSIGNED,
                driver: { id: "driver-1", userId: "driver-user-1", status: "BUSY" },
            });

            await expect(
                service.updateStatus("ride-1", "rider-1", RideStatus.DRIVER_ARRIVING),
            ).rejects.toThrow(ForbiddenException);
        });

        it("prevents assigned driver from moving ride to invalid status", async () => {
            prisma.ride.findUnique.mockResolvedValue({
                id: "ride-1",
                riderId: "rider-1",
                driverId: "driver-1",
                status: RideStatus.COMPLETED,
                driver: { id: "driver-1", userId: "driver-user-1", status: "AVAILABLE" },
            });

            await expect(
                service.updateStatus("ride-1", "driver-user-1", RideStatus.CANCELLED),
            ).rejects.toThrow(BadRequestException);
        });
    });

    describe("acceptRide concurrent driver claims & eligibility", () => {
        const availableDriver = {
            id: "driver-1",
            userId: "driver-user-1",
            status: "AVAILABLE",
            vehicle: {
                make: "Maruti",
                model: "Swift",
                year: 2023,
                plateNumber: "TS09AB1234",
            },
        };

        it("rejects acceptance if driver has no registered vehicle", async () => {
            prisma.driver.findUnique.mockResolvedValue({
                ...availableDriver,
                vehicle: null,
            });

            await expect(
                service.acceptRide("ride-1", "driver-user-1"),
            ).rejects.toThrow(BadRequestException);
        });

        it("rejects acceptance when driver vehicle type does not match rideType", async () => {
            prisma.driver.findUnique.mockResolvedValue(availableDriver);
            prisma.ride.findUnique.mockResolvedValue({ rideType: RideType.XL });

            await expect(
                service.acceptRide("ride-1", "driver-user-1"),
            ).rejects.toThrow(BadRequestException);
            expect(prisma.driver.updateMany).not.toHaveBeenCalled();
        });

        it("throws ConflictException when driver is claimed concurrently by another request", async () => {
            prisma.driver.findUnique.mockResolvedValue(availableDriver);
            prisma.ride.findUnique.mockResolvedValue({ rideType: RideType.GO });
            prisma.driver.updateMany.mockResolvedValue({ count: 0 });

            await expect(
                service.acceptRide("ride-1", "driver-user-1"),
            ).rejects.toThrow(ConflictException);
            expect(prisma.ride.updateMany).not.toHaveBeenCalled();
        });

        it("throws ConflictException when another driver already claimed the ride", async () => {
            prisma.driver.findUnique.mockResolvedValue(availableDriver);
            prisma.ride.findUnique.mockResolvedValue({ rideType: RideType.GO });
            prisma.driver.updateMany.mockResolvedValue({ count: 1 });
            prisma.ride.updateMany.mockResolvedValue({ count: 0 });

            await expect(
                service.acceptRide("ride-1", "driver-user-1"),
            ).rejects.toThrow(ConflictException);
        });
    });
});
