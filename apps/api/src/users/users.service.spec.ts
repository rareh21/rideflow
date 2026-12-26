import { Test, TestingModule } from "@nestjs/testing";
import { UserRole } from "@prisma/client";
import { UsersService } from "./users.service";
import { PrismaService } from "../prisma/prisma.service";

describe("UsersService", () => {
    let service: UsersService;
    let prisma: {
        user: {
            count: jest.Mock;
            findMany: jest.Mock;
            findUnique: jest.Mock;
        };
    };

    beforeEach(async () => {
        prisma = {
            user: {
                count: jest.fn(),
                findMany: jest.fn(),
                findUnique: jest.fn(),
            },
        };

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                UsersService,
                { provide: PrismaService, useValue: prisma },
            ],
        }).compile();

        service = module.get<UsersService>(UsersService);
    });

    it("should be defined", () => {
        expect(service).toBeDefined();
    });

    describe("listUsersForAdmin", () => {
        it("returns paginated safe user records without passwordHash", async () => {
            const now = new Date("2026-12-27T00:00:00.000Z");
            prisma.user.count.mockResolvedValue(1);
            prisma.user.findMany.mockResolvedValue([
                {
                    id: "u-1",
                    name: "Alice Rider",
                    email: "alice@example.com",
                    role: UserRole.RIDER,
                    createdAt: now,
                    updatedAt: now,
                    driver: null,
                    driverApplication: { id: "app-1", status: "PENDING" },
                    _count: { ridesAsRider: 4 },
                },
            ]);

            const result = await service.listUsersForAdmin({
                page: 1,
                limit: 10,
                role: UserRole.RIDER,
                search: "alice",
            });

            expect(prisma.user.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: expect.objectContaining({
                        role: UserRole.RIDER,
                        OR: [
                            { name: { contains: "alice", mode: "insensitive" } },
                            { email: { contains: "alice", mode: "insensitive" } },
                        ],
                    }),
                    select: expect.not.objectContaining({
                        passwordHash: true,
                    }),
                }),
            );

            expect(result.items).toEqual([
                {
                    id: "u-1",
                    name: "Alice Rider",
                    email: "alice@example.com",
                    role: UserRole.RIDER,
                    createdAt: now,
                    updatedAt: now,
                    riderTripsCount: 4,
                    driver: null,
                    driverApplication: { id: "app-1", status: "PENDING" },
                },
            ]);
            expect(result.meta).toEqual({
                total: 1,
                page: 1,
                limit: 10,
                totalPages: 1,
                hasPreviousPage: false,
                hasNextPage: false,
            });
        });

        it("omits role and search filters when not provided", async () => {
            prisma.user.count.mockResolvedValue(0);
            prisma.user.findMany.mockResolvedValue([]);

            const result = await service.listUsersForAdmin({});

            expect(prisma.user.count).toHaveBeenCalledWith({ where: {} });
            expect(result.items).toEqual([]);
            expect(result.meta.totalPages).toBe(1);
        });
    });
});
