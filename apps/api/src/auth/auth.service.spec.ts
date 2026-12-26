import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';

describe('AuthService', () => {
    let service: AuthService;
    let prisma: {
        user: any;
        refreshToken: any;
        $transaction: jest.Mock;
    };
    let jwtService: {
        signAsync: jest.Mock;
    };

    beforeEach(async () => {
        prisma = {
            user: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                create: jest.fn(),
            },
            refreshToken: {
                findFirst: jest.fn(),
                create: jest.fn(),
                deleteMany: jest.fn(),
            },
            $transaction: jest.fn((cb: any) => cb(prisma)),
        };

        jwtService = {
            signAsync: jest.fn(),
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                AuthService,
                {
                    provide: PrismaService,
                    useValue: prisma,
                },
                {
                    provide: JwtService,
                    useValue: jwtService,
                },
            ],
        }).compile();

        service = module.get<AuthService>(AuthService);
    });

    it('should be defined', () => {
        expect(service).toBeDefined();
    });

    describe('getCurrentUser', () => {
        it('should return user details and fresh access token for valid user', async () => {
            const mockUser = {
                id: 'u-123',
                name: 'Alex Rivera',
                email: 'alex@example.com',
                role: 'DRIVER',
            };
            prisma.user.findUnique.mockResolvedValue(mockUser);
            jwtService.signAsync.mockResolvedValue('new-jwt-token');

            const result = await service.getCurrentUser('u-123');

            expect(prisma.user.findUnique).toHaveBeenCalledWith({
                where: { id: 'u-123' },
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                },
            });
            expect(jwtService.signAsync).toHaveBeenCalledWith({
                sub: 'u-123',
                role: 'DRIVER',
            });
            expect(result).toEqual({
                user: {
                    userId: 'u-123',
                    name: 'Alex Rivera',
                    email: 'alex@example.com',
                    role: 'DRIVER',
                },
                accessToken: 'new-jwt-token',
                message: 'You are authenticated',
            });
        });

        it('should throw UnauthorizedException if user not found in database', async () => {
            prisma.user.findUnique.mockResolvedValue(null);

            await expect(service.getCurrentUser('missing-user')).rejects.toThrow(
                UnauthorizedException,
            );
        });
    });

    describe('refresh', () => {
        it('rotates a valid refresh token and returns fresh access + refresh tokens', async () => {
            const future = new Date(Date.now() + 60_000);
            prisma.refreshToken.findFirst.mockResolvedValue({
                id: 'rt-1',
                userId: 'u-123',
                tokenHash: 'hash',
                expiresAt: future,
                user: {
                    id: 'u-123',
                    name: 'Alex Rivera',
                    email: 'alex@example.com',
                    role: 'RIDER',
                },
            });
            prisma.refreshToken.deleteMany.mockResolvedValue({ count: 1 });
            prisma.refreshToken.create.mockResolvedValue({ id: 'rt-2' });
            jwtService.signAsync.mockResolvedValue('fresh-access-jwt');

            const result = await service.refresh('raw-refresh-token');

            expect(result.accessToken).toBe('fresh-access-jwt');
            expect(result.refreshToken).toBeTruthy();
            expect(result.refreshToken).not.toBe('raw-refresh-token');
            expect(result.user.id).toBe('u-123');
            expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { id: 'rt-1' } });
            expect(prisma.refreshToken.create).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        userId: 'u-123',
                        tokenHash: expect.any(String),
                        expiresAt: expect.any(Date),
                    }),
                }),
            );
        });

        it('rejects unknown refresh tokens', async () => {
            prisma.refreshToken.findFirst.mockResolvedValue(null);

            await expect(service.refresh('unknown-token')).rejects.toThrow(
                UnauthorizedException,
            );
        });

        it('deletes and rejects expired refresh tokens', async () => {
            prisma.refreshToken.findFirst.mockResolvedValue({
                id: 'rt-expired',
                userId: 'u-123',
                expiresAt: new Date(Date.now() - 1_000),
                user: { id: 'u-123', name: 'Alex', email: 'alex@example.com', role: 'RIDER' },
            });
            prisma.refreshToken.deleteMany.mockResolvedValue({ count: 1 });

            await expect(service.refresh('expired-token')).rejects.toThrow(
                UnauthorizedException,
            );
            expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
                where: { id: 'rt-expired' },
            });
        });

        it('rejects replayed refresh token during concurrent rotation race', async () => {
            prisma.refreshToken.findFirst.mockResolvedValue({
                id: 'rt-race',
                userId: 'u-123',
                expiresAt: new Date(Date.now() + 60_000),
                user: { id: 'u-123', name: 'Alex', email: 'alex@example.com', role: 'RIDER' },
            });
            prisma.refreshToken.deleteMany.mockResolvedValue({ count: 0 });

            await expect(service.refresh('replayed-token')).rejects.toThrow(
                UnauthorizedException,
            );
            expect(prisma.refreshToken.create).not.toHaveBeenCalled();
        });
    });
});
