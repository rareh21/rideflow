import {
    BadRequestException,
    ConflictException,
    Injectable,
    UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import * as bcrypt from "bcrypt";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";
import { JwtService } from "@nestjs/jwt/dist/jwt.service";
import { UserRole } from "@prisma/client/edge";

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly jwtService: JwtService
    ) { }

    private hashRefreshToken(token: string): string {
        return createHash("sha256").update(token).digest("hex");
    }

    private getResetSecret(passwordHash: string): string {
        const base = process.env.JWT_REFRESH_SECRET ?? process.env.JWT_ACCESS_SECRET ?? "";
        return createHash("sha256")
            .update(`${base}:${passwordHash}`)
            .digest("hex");
    }

    private async issueRefreshToken(
        userId: string,
        db: { refreshToken: PrismaService["refreshToken"] } = this.prisma,
    ): Promise<string> {
        const rawToken = randomBytes(48).toString("base64url");
        const tokenHash = this.hashRefreshToken(rawToken);
        const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS);

        await db.refreshToken.create({
            data: {
                userId,
                tokenHash,
                expiresAt,
            },
        });

        return rawToken;
    }

    async register(dto: RegisterDto) {
        const email = dto.email.trim().toLowerCase();
        const existingUser = await this.prisma.user.findFirst({
            where: {
                email: {
                    equals: email,
                    mode: "insensitive",
                },
            },
        });

        if (existingUser) {
            throw new ConflictException("Email already registered");
        }

        const passwordHash = await bcrypt.hash(dto.password, 12);

        const user = await this.prisma.user.create({
            data: {
                name: dto.name.trim(),
                email: email,
                passwordHash,
                role: UserRole.RIDER,
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
            },
        });

        return user;
    }

    async login(dto: LoginDto) {
        const email = dto.email.trim().toLowerCase();
        const user =
            await this.prisma.user.findFirst({
                where: {
                    email: {
                        equals: email,
                        mode: "insensitive",
                    },
                },
            });

        if (!user) {
            throw new UnauthorizedException("Invalid credentials");
        }

        const passwordValid = await bcrypt.compare(
            dto.password,
            user.passwordHash,
        );

        if (!passwordValid) {
            throw new UnauthorizedException("Invalid credentials");
        }

        const accessToken = await this.jwtService.signAsync({
            sub: user.id,
            role: user.role,
        });
        const refreshToken = await this.issueRefreshToken(user.id);

        return {
            accessToken,
            refreshToken,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
        };
    }

    async refresh(rawRefreshToken: string) {
        const tokenHash = this.hashRefreshToken(rawRefreshToken.trim());
        const existing = await this.prisma.refreshToken.findFirst({
            where: { tokenHash },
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

        if (!existing) {
            throw new UnauthorizedException("Invalid refresh token");
        }

        if (existing.expiresAt.getTime() <= Date.now()) {
            await this.prisma.refreshToken.deleteMany({
                where: { id: existing.id },
            });
            throw new UnauthorizedException("Refresh token expired");
        }

        const rotatedRefreshToken = await this.prisma.$transaction(async (tx) => {
            const deleted = await tx.refreshToken.deleteMany({
                where: { id: existing.id },
            });

            if (deleted.count === 0) {
                throw new UnauthorizedException("Refresh token has already been used");
            }

            return this.issueRefreshToken(existing.userId, tx);
        });

        const accessToken = await this.jwtService.signAsync({
            sub: existing.user.id,
            role: existing.user.role,
        });

        return {
            accessToken,
            refreshToken: rotatedRefreshToken,
            user: existing.user,
        };
    }

    async getCurrentUser(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
            },
        });

        if (!user) {
            throw new UnauthorizedException("User not found");
        }

        const accessToken = await this.jwtService.signAsync({
            sub: user.id,
            role: user.role,
        });

        return {
            user: {
                userId: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
            accessToken,
            message: "You are authenticated",
        };
    }

    async logout(userId: string) {
        await this.prisma.refreshToken.deleteMany({
            where: { userId },
        });

        return {
            success: true,
            message: 'Logged out successfully',
        };
    }

    async requestPasswordReset(email: string) {
        const normalizedEmail = email.trim().toLowerCase();
        const genericMessage =
            "If an account exists for this email, a password reset link has been prepared.";

        const user = await this.prisma.user.findFirst({
            where: {
                email: {
                    equals: normalizedEmail,
                    mode: "insensitive",
                },
            },
            select: {
                id: true,
                passwordHash: true,
            },
        });

        if (!user) {
            return { message: genericMessage };
        }

        const resetToken = await this.jwtService.signAsync(
            {
                sub: user.id,
                purpose: "password_reset",
            },
            {
                secret: this.getResetSecret(user.passwordHash),
                expiresIn: "15m",
            },
        );

        const exposeDemoToken =
            process.env.NODE_ENV !== "production" ||
            process.env.ALLOW_DEMO_PASSWORD_RESET === "true";

        return {
            message: genericMessage,
            ...(exposeDemoToken ? { resetToken } : {}),
        };
    }

    async resetPassword(token: string, newPassword: string) {
        const decoded = this.jwtService.decode(token) as
            | { sub?: string; purpose?: string }
            | null;

        if (!decoded?.sub || decoded.purpose !== "password_reset") {
            throw new BadRequestException("Invalid or expired password reset link");
        }

        const user = await this.prisma.user.findUnique({
            where: { id: decoded.sub },
            select: {
                id: true,
                passwordHash: true,
            },
        });

        if (!user) {
            throw new BadRequestException("Invalid or expired password reset link");
        }

        try {
            await this.jwtService.verifyAsync(token, {
                secret: this.getResetSecret(user.passwordHash),
            });
        } catch {
            throw new BadRequestException("Invalid or expired password reset link");
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);

        await this.prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { id: user.id },
                data: { passwordHash },
            });

            await tx.refreshToken.deleteMany({
                where: { userId: user.id },
            });
        });

        return {
            success: true,
            message: "Password has been reset. You can now sign in.",
        };
    }
}
