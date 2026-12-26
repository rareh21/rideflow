import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { DriversService } from './drivers.service';
import { PrismaService } from '../prisma/prisma.service';
import { DriverStatus, UserRole } from '@prisma/client';

describe('DriversService', () => {
    let service: DriversService;
    let prisma: {
        user: any;
        driver: any;
        driverApplication: any;
        ride: any;
        $transaction: any;
    };

    beforeEach(async () => {
        prisma = {
            user: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
            },
            driver: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
            },
            driverApplication: {
                findUnique: jest.fn(),
                findMany: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
            },
            ride: {
                findMany: jest.fn(),
            },
            $transaction: jest.fn((callback) => callback(prisma)),
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                DriversService,
                {
                    provide: PrismaService,
                    useValue: prisma,
                },
            ],
        }).compile();

        service = module.get<DriversService>(DriversService);
    });

    it('should be defined', () => {
        expect(service).toBeDefined();
    });

    describe('apply', () => {
        it('should throw NotFoundException if user is not found', async () => {
            prisma.user.findUnique.mockResolvedValue(null);

            await expect(
                service.apply('missing-user', { licenseNumber: 'DL123' }),
            ).rejects.toThrow(NotFoundException);
        });

        it('should throw ConflictException if user is already a driver', async () => {
            prisma.user.findUnique.mockResolvedValue({
                id: 'user-1',
                role: UserRole.DRIVER,
                driver: { id: 'driver-1' },
                driverApplication: null,
            });

            await expect(
                service.apply('user-1', { licenseNumber: 'DL123' }),
            ).rejects.toThrow(ConflictException);
        });

        it('should throw ConflictException if user already has a pending application', async () => {
            prisma.user.findUnique.mockResolvedValue({
                id: 'user-1',
                role: UserRole.RIDER,
                driver: null,
                driverApplication: { id: 'app-1', status: 'PENDING' },
            });

            await expect(
                service.apply('user-1', { licenseNumber: 'DL123' }),
            ).rejects.toThrow(ConflictException);
        });

        it('should allow re-applying by updating previous rejected application', async () => {
            prisma.user.findUnique.mockResolvedValue({
                id: 'user-1',
                role: UserRole.RIDER,
                driver: null,
                driverApplication: { id: 'app-1', status: 'REJECTED' },
            });

            const updatedApp = {
                id: 'app-1',
                status: 'PENDING',
                licenseNumber: 'NEW_DL_99',
            };
            prisma.driverApplication.update.mockResolvedValue(updatedApp);

            const result = await service.apply('user-1', { licenseNumber: 'NEW_DL_99' });

            expect(prisma.driverApplication.update).toHaveBeenCalledWith({
                where: { id: 'app-1' },
                data: expect.objectContaining({
                    status: 'PENDING',
                    licenseNumber: 'NEW_DL_99',
                    rejectionReason: null,
                }),
            });
            expect(result).toEqual(updatedApp);
        });

        it('should create new application for rider with no previous application', async () => {
            prisma.user.findUnique.mockResolvedValue({
                id: 'user-2',
                role: UserRole.RIDER,
                driver: null,
                driverApplication: null,
            });

            const created = { id: 'app-new', userId: 'user-2', status: 'PENDING' };
            prisma.driverApplication.create.mockResolvedValue(created);

            const result = await service.apply('user-2', { licenseNumber: 'DL_NEW_1' });

            expect(prisma.driverApplication.create).toHaveBeenCalledWith({
                data: {
                    userId: 'user-2',
                    licenseNumber: 'DL_NEW_1',
                },
            });
            expect(result).toEqual(created);
        });
    });

    describe('getApplicationById', () => {
        it('should find application by its primary key id', async () => {
            const mockApp = { id: 'app-100', userId: 'u-100', status: 'PENDING' };
            prisma.driverApplication.findUnique.mockResolvedValue(mockApp);

            const result = await service.getApplicationById('app-100');

            expect(prisma.driverApplication.findUnique).toHaveBeenCalledWith({
                where: { id: 'app-100' },
                include: expect.any(Object),
            });
            expect(result).toEqual(mockApp);
        });

        it('should throw NotFoundException if application id does not exist', async () => {
            prisma.driverApplication.findUnique.mockResolvedValue(null);

            await expect(service.getApplicationById('missing-app')).rejects.toThrow(NotFoundException);
        });
    });

    describe('reviewApplication', () => {
        it('should throw NotFoundException if application does not exist', async () => {
            prisma.driverApplication.findUnique.mockResolvedValue(null);

            await expect(
                service.reviewApplication('app-x', 'admin-1', { status: 'APPROVED' }),
            ).rejects.toThrow(NotFoundException);
        });

        it('should throw BadRequestException if application is not in PENDING status', async () => {
            prisma.driverApplication.findUnique.mockResolvedValue({
                id: 'app-x',
                status: 'APPROVED',
            });

            await expect(
                service.reviewApplication('app-x', 'admin-1', { status: 'APPROVED' }),
            ).rejects.toThrow(BadRequestException);
        });

        it('should throw BadRequestException if status is REJECTED but no rejectionReason is provided', async () => {
            prisma.driverApplication.findUnique.mockResolvedValue({
                id: 'app-x',
                status: 'PENDING',
            });

            await expect(
                service.reviewApplication('app-x', 'admin-1', { status: 'REJECTED', rejectionReason: '   ' }),
            ).rejects.toThrow(BadRequestException);
        });

        it('should approve application: create Driver, promote User to DRIVER, and mark application APPROVED in a transaction', async () => {
            const application = {
                id: 'app-200',
                userId: 'user-200',
                licenseNumber: 'DL-VERIFIED-123',
                status: 'PENDING',
            };
            prisma.driverApplication.findUnique.mockResolvedValue(application);

            const mockDriver = { id: 'driver-200', userId: 'user-200', status: DriverStatus.OFFLINE };
            prisma.driver.create.mockResolvedValue(mockDriver);
            prisma.user.update.mockResolvedValue({ id: 'user-200', role: UserRole.DRIVER });
            prisma.driverApplication.update.mockResolvedValue({
                id: 'app-200',
                status: 'APPROVED',
                reviewedById: 'admin-1',
            });

            const result = await service.reviewApplication('app-200', 'admin-1', { status: 'APPROVED' });

            expect(prisma.$transaction).toHaveBeenCalled();
            expect(prisma.driver.create).toHaveBeenCalledWith({
                data: {
                    userId: 'user-200',
                    licenseNumber: 'DL-VERIFIED-123',
                    status: 'OFFLINE',
                },
            });
            expect(prisma.user.update).toHaveBeenCalledWith({
                where: { id: 'user-200' },
                data: { role: UserRole.DRIVER },
            });
            expect(result.status).toEqual('APPROVED');
        });

        it('should reject application: update status to REJECTED and store trimmed rejection reason', async () => {
            const application = {
                id: 'app-300',
                userId: 'user-300',
                status: 'PENDING',
            };
            prisma.driverApplication.findUnique.mockResolvedValue(application);

            prisma.driverApplication.update.mockResolvedValue({
                id: 'app-300',
                status: 'REJECTED',
                rejectionReason: 'Licence image is blurred',
                reviewedById: 'admin-1',
            });

            const result = await service.reviewApplication('app-300', 'admin-1', {
                status: 'REJECTED',
                rejectionReason: '  Licence image is blurred  ',
            });

            expect(prisma.driverApplication.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: 'app-300' },
                    data: expect.objectContaining({
                        status: 'REJECTED',
                        rejectionReason: 'Licence image is blurred',
                    }),
                }),
            );
            expect(result.status).toEqual('REJECTED');
        });
    });

    describe('updateStatus', () => {
        it('should allow valid driver transitions (e.g. OFFLINE -> AVAILABLE)', async () => {
            prisma.driver.findUnique.mockResolvedValue({
                id: 'd-1',
                userId: 'u-1',
                status: DriverStatus.OFFLINE,
            });

            prisma.driver.update.mockResolvedValue({
                id: 'd-1',
                status: DriverStatus.AVAILABLE,
                updatedAt: new Date(),
            });

            const result = await service.updateStatus('u-1', DriverStatus.AVAILABLE);
            expect(result.status).toBe(DriverStatus.AVAILABLE);
        });

        it('should reject invalid driver status transitions (e.g. OFFLINE -> BUSY)', async () => {
            prisma.driver.findUnique.mockResolvedValue({
                id: 'd-1',
                userId: 'u-1',
                status: DriverStatus.OFFLINE,
            });

            await expect(
                service.updateStatus('u-1', DriverStatus.BUSY),
            ).rejects.toThrow(BadRequestException);
        });
    });

    describe('updateStatusByAdmin', () => {
        it('forces an AVAILABLE driver OFFLINE', async () => {
            prisma.driver.findUnique.mockResolvedValue({
                id: 'd-1',
                status: DriverStatus.AVAILABLE,
                updatedAt: new Date(),
            });
            prisma.driver.update.mockResolvedValue({
                id: 'd-1',
                status: DriverStatus.OFFLINE,
                updatedAt: new Date(),
            });

            const result = await service.updateStatusByAdmin('d-1', DriverStatus.OFFLINE);

            expect(result.status).toBe(DriverStatus.OFFLINE);
            expect(prisma.driver.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: 'd-1' },
                    data: { status: DriverStatus.OFFLINE },
                }),
            );
        });

        it('rejects setting a driver directly to BUSY', async () => {
            await expect(
                service.updateStatusByAdmin('d-1', DriverStatus.BUSY),
            ).rejects.toThrow(BadRequestException);
        });

        it('rejects forcing a BUSY driver OFFLINE', async () => {
            prisma.driver.findUnique.mockResolvedValue({
                id: 'd-1',
                status: DriverStatus.BUSY,
                updatedAt: new Date(),
            });

            await expect(
                service.updateStatusByAdmin('d-1', DriverStatus.OFFLINE),
            ).rejects.toThrow(BadRequestException);
        });

        it('throws NotFoundException when driver does not exist', async () => {
            prisma.driver.findUnique.mockResolvedValue(null);

            await expect(
                service.updateStatusByAdmin('missing-driver', DriverStatus.OFFLINE),
            ).rejects.toThrow(NotFoundException);
        });
    });

    describe('getMyEarnings', () => {
        it('throws NotFoundException when driver profile does not exist', async () => {
            prisma.driver.findUnique.mockResolvedValue(null);

            await expect(service.getMyEarnings('missing-user')).rejects.toThrow(
                NotFoundException,
            );
        });

        it('aggregates fares, tips, today/week totals, and payment breakdown cleanly', async () => {
            prisma.driver.findUnique.mockResolvedValue({ id: 'd-1' });
            const today = new Date();
            const threeDaysAgo = new Date(today.getTime() - 3 * 24 * 60 * 60 * 1000);
            const twentyDaysAgo = new Date(today.getTime() - 20 * 24 * 60 * 60 * 1000);

            prisma.ride.findMany.mockResolvedValue([
                {
                    id: 'r-1',
                    rideType: 'GO',
                    estimatedFare: '200',
                    estimatedDistanceKm: '6.2',
                    estimatedDurationMinutes: 18,
                    paymentMethod: 'UPI',
                    completedAt: today,
                    updatedAt: today,
                    pickupLocation: { label: 'Point A' },
                    destinationLocation: { label: 'Point B' },
                    payment: { amount: '200', tipAmount: '50', currency: 'INR', method: 'UPI', status: 'SUCCEEDED' },
                },
                {
                    id: 'r-2',
                    rideType: 'PLUS',
                    estimatedFare: '300',
                    estimatedDistanceKm: '9.0',
                    estimatedDurationMinutes: 24,
                    paymentMethod: 'CARD',
                    completedAt: threeDaysAgo,
                    updatedAt: threeDaysAgo,
                    pickupLocation: { label: 'Point C' },
                    destinationLocation: { label: 'Point D' },
                    payment: { amount: '300', tipAmount: '0', currency: 'INR', method: 'CARD', status: 'SUCCEEDED' },
                },
                {
                    id: 'r-3',
                    rideType: 'XL',
                    estimatedFare: '500',
                    estimatedDistanceKm: '15.0',
                    estimatedDurationMinutes: 35,
                    paymentMethod: 'CASH',
                    completedAt: twentyDaysAgo,
                    updatedAt: twentyDaysAgo,
                    pickupLocation: { label: 'Point E' },
                    destinationLocation: { label: 'Point F' },
                    payment: null,
                },
            ]);

            const result = await service.getMyEarnings('u-1');

            expect(result.totalTrips).toBe(3);
            expect(result.totalFares).toBe(1000);
            expect(result.totalTips).toBe(50);
            expect(result.totalEarnings).toBe(1050);
            expect(result.todayTrips).toBe(1);
            expect(result.todayEarnings).toBe(250);
            expect(result.weekTrips).toBe(2);
            expect(result.weekEarnings).toBe(550);
            expect(result.averagePerTrip).toBe(350);
            expect(result.paymentBreakdown).toEqual({
                UPI: 250,
                CARD: 300,
                CASH: 500,
            });
            expect(result.recentTrips).toHaveLength(3);
        });
    });
});
