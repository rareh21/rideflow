import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
    UnauthorizedException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { UpdatePreferencesDto } from "./dto/update-preferences.dto";
import { UpdateSavedPlaceDto } from "./dto/update-saved-place.dto";
import { CreateSavedPlaceDto } from "./dto/create-saved-place.dto";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { AdminUsersQueryDto } from "./dto/admin-users-query.dto";
import * as bcrypt from "bcrypt";

@Injectable()
export class UsersService {
    constructor(private readonly prisma: PrismaService) { }

    async listUsersForAdmin(query: AdminUsersQueryDto) {
        const page = query.page ?? 1;
        const limit = query.limit ?? 10;
        const skip = (page - 1) * limit;
        const search = query.search?.trim();

        const where: Prisma.UserWhereInput = {
            ...(query.role ? { role: query.role } : {}),
            ...(search
                ? {
                    OR: [
                        { name: { contains: search, mode: "insensitive" } },
                        { email: { contains: search, mode: "insensitive" } },
                    ],
                }
                : {}),
        };

        const [total, items] = await Promise.all([
            this.prisma.user.count({ where }),
            this.prisma.user.findMany({
                where,
                skip,
                take: limit,
                orderBy: [
                    { createdAt: "desc" },
                    { id: "desc" },
                ],
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                    createdAt: true,
                    updatedAt: true,
                    driver: {
                        select: {
                            id: true,
                            status: true,
                            licenseNumber: true,
                            vehicle: {
                                select: {
                                    make: true,
                                    model: true,
                                    year: true,
                                    plateNumber: true,
                                },
                            },
                        },
                    },
                    driverApplication: {
                        select: {
                            id: true,
                            status: true,
                        },
                    },
                    _count: {
                        select: {
                            ridesAsRider: true,
                        },
                    },
                },
            }),
        ]);

        const totalPages = Math.ceil(total / limit) || 1;

        return {
            items: items.map((user) => ({
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                createdAt: user.createdAt,
                updatedAt: user.updatedAt,
                riderTripsCount: user._count.ridesAsRider,
                driver: user.driver,
                driverApplication: user.driverApplication,
            })),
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

    async findById(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: {
                id: userId,
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        if (!user) {
            throw new NotFoundException("User not found");
        }

        return user;
    }

    async updateProfile(
        userId: string,
        dto: UpdateProfileDto,
    ) {
        if (
            dto.name === undefined &&
            dto.email === undefined
        ) {
            throw new BadRequestException(
                "At least one field is required",
            );
        }

        const user = await this.prisma.user.findUnique({
            where: {
                id: userId,
            },
        });

        if (!user) {
            throw new NotFoundException("User not found");
        }

        if (
            dto.email !== undefined &&
            dto.email.toLowerCase() !== user.email.toLowerCase()
        ) {
            const existingUser =
                await this.prisma.user.findUnique({
                    where: {
                        email: dto.email.toLowerCase(),
                    },
                });

            if (existingUser && existingUser.id !== userId) {
                throw new ConflictException(
                    "Email is already in use",
                );
            }
        }

        const updatedUser = await this.prisma.user.update({
            where: {
                id: userId,
            },
            data: {
                ...(dto.name !== undefined && {
                    name: dto.name.trim(),
                }),
                ...(dto.email !== undefined && {
                    email: dto.email.toLowerCase().trim(),
                }),
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true,
                updatedAt: true,
            },
        });

        return updatedUser;
    }

    async getPreferences(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: {
                id: userId,
            },
            select: {
                id: true,
            },
        });

        if (!user) {
            throw new NotFoundException("User not found");
        }

        return this.prisma.userPreference.upsert({
            where: {
                userId,
            },
            create: {
                userId,
            },
            update: {},
        });
    }

    async updatePreferences(
        userId: string,
        dto: UpdatePreferencesDto,
    ) {
        const user = await this.prisma.user.findUnique({
            where: {
                id: userId,
            },
            select: {
                id: true,
            },
        });

        if (!user) {
            throw new NotFoundException("User not found");
        }

        return this.prisma.userPreference.upsert({
            where: {
                userId,
            },
            create: {
                userId,
                ...dto,
            },
            update: {
                ...dto,
            },
        });
    }

    async getSavedPlaces(userId: string) {
        return this.prisma.savedPlace.findMany({
            where: {
                userId,
            },
            orderBy: {
                createdAt: "asc",
            },
        });
    }

    async createSavedPlace(
        userId: string,
        dto: CreateSavedPlaceDto,
    ) {
        return this.prisma.savedPlace.create({
            data: {
                userId,
                label: dto.label.trim(),
                address: dto.address.trim(),
                latitude: dto.latitude,
                longitude: dto.longitude,
            },
        });
    }

    async updateSavedPlace(
        userId: string,
        placeId: string,
        dto: UpdateSavedPlaceDto,
    ) {
        const place = await this.prisma.savedPlace.findFirst({
            where: {
                id: placeId,
                userId,
            },
        });

        if (!place) {
            throw new NotFoundException("Saved place not found");
        }

        return this.prisma.savedPlace.update({
            where: {
                id: placeId,
            },
            data: {
                ...(dto.label !== undefined && {
                    label: dto.label.trim(),
                }),
                ...(dto.address !== undefined && {
                    address: dto.address.trim(),
                }),
                ...(dto.latitude !== undefined && {
                    latitude: dto.latitude,
                }),
                ...(dto.longitude !== undefined && {
                    longitude: dto.longitude,
                }),
            },
        });
    }

    async deleteSavedPlace(
        userId: string,
        placeId: string,
    ) {
        const place = await this.prisma.savedPlace.findFirst({
            where: {
                id: placeId,
                userId,
            },
        });

        if (!place) {
            throw new NotFoundException("Saved place not found");
        }

        await this.prisma.savedPlace.delete({
            where: {
                id: placeId,
            },
        });

        return {
            success: true,
        };
    }

    async changePassword(
        userId: string,
        dto: ChangePasswordDto,
    ) {
        const user = await this.prisma.user.findUnique({
            where: {
                id: userId,
            },
        });

        if (!user) {
            throw new NotFoundException("User not found");
        }

        const passwordMatches = await bcrypt.compare(
            dto.currentPassword,
            user.passwordHash,
        );

        if (!passwordMatches) {
            throw new UnauthorizedException(
                "Current password is incorrect",
            );
        }

        const samePassword = await bcrypt.compare(
            dto.newPassword,
            user.passwordHash,
        );

        if (samePassword) {
            throw new BadRequestException(
                "New password must be different from the current password",
            );
        }

        const passwordHash = await bcrypt.hash(
            dto.newPassword,
            12,
        );

        await this.prisma.user.update({
            where: {
                id: userId,
            },
            data: {
                passwordHash,
            },
        });

        // Invalidate existing refresh tokens.
        await this.prisma.refreshToken.deleteMany({
            where: {
                userId,
            },
        });

        return {
            success: true,
        };
    }

    async getUserRating(userId: string) {
        const aggregate = await this.prisma.rideReview.aggregate({
            where: { revieweeId: userId },
            _avg: { rating: true },
            _count: { rating: true },
        });

        const totalRatings = aggregate._count.rating;
        const averageRating =
            totalRatings > 0 && aggregate._avg.rating !== null
                ? Math.round(aggregate._avg.rating * 10) / 10
                : null;

        return {
            averageRating,
            totalRatings,
        };
    }
}