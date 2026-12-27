import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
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
        decode: jest.Mock;
        verifyAsync: jest.Mock;
    };

    beforeEach(async () => {
        prisma = {
            user: {
                findUnique: jest.fn(),
                findFirst: jest.fn(),
                create: jest.fn(),
                update: jest.fn(),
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
            decode: jest.fn(),
            verifyAsync: jest.fn(),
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

    describe('password reset flow', () => {
        it('returns generic message without token for unknown email', async () => {
            prisma.user.findFirst.mockResolvedValue(null);

            const result = await service.requestPasswordReset('nobody@example.com');

            expect(result.message).toMatch(/If an account exists/i);
            expect((result as { resetToken?: string }).resetToken).toBeUndefined();
            expect(jwtService.signAsync).not.toHaveBeenCalled();
        });

        it('returns a 15m resetToken in non-production for an existing user', async () => {
            const prevEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = 'test';
            try {
                prisma.user.findFirst.mockResolvedValue({
                    id: 'u-123',
                    passwordHash: 'hashed-pw-1',
                });
                jwtService.signAsync.mockResolvedValue('reset-jwt-123');

                const result = await service.requestPasswordReset('Alex@Example.com');

                expect((result as { resetToken?: string }).resetToken).toBe('reset-jwt-123');
                expect(jwtService.signAsync).toHaveBeenCalledWith(
                    { sub: 'u-123', purpose: 'password_reset' },
                    expect.objectContaining({ expiresIn: '15m' }),
                );
            } finally {
                process.env.NODE_ENV = prevEnv;
            }
        });

        it('updates password and revokes refresh tokens for a valid reset token', async () => {
            jwtService.decode.mockReturnValue({ sub: 'u-123', purpose: 'password_reset' });
            prisma.user.findUnique.mockResolvedValue({
                id: 'u-123',
                passwordHash: 'old-hash',
            });
            jwtService.verifyAsync.mockResolvedValue({ sub: 'u-123', purpose: 'password_reset' });
            prisma.user.update.mockResolvedValue({ id: 'u-123' });
            prisma.refreshToken.deleteMany.mockResolvedValue({ count: 2 });

            const result = await service.resetPassword('valid-reset-jwt', 'NewStrongPass1!');

            expect(result.success).toBe(true);
            expect(prisma.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: 'u-123' },
                    data: { passwordHash: expect.any(String) },
                }),
            );
            expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
                where: { userId: 'u-123' },
            });
        });

        it('rejects invalid or wrong-purpose reset tokens', async () => {
            jwtService.decode.mockReturnValue({ sub: 'u-123', purpose: 'access' });

            await expect(
                service.resetPassword('wrong-purpose-jwt', 'NewStrongPass1!'),
            ).rejects.toThrow(BadRequestException);
            expect(prisma.user.update).not.toHaveBeenCalled();
        });
    });
});
