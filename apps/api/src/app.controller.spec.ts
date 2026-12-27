import { Test, TestingModule } from "@nestjs/testing";
import { AppController } from "./app.controller";
import { PrismaService } from "./prisma/prisma.service";

describe("AppController", () => {
    let appController: AppController;
    let prisma: {
        $queryRaw: jest.Mock;
        user: { count: jest.Mock };
    };

    beforeEach(async () => {
        prisma = {
            $queryRaw: jest.fn().mockResolvedValue([{ "?column?": 1 }]),
            user: {
                count: jest.fn().mockResolvedValue(42),
            },
        };

        const app: TestingModule = await Test.createTestingModule({
            controllers: [AppController],
            providers: [{ provide: PrismaService, useValue: prisma }],
        }).compile();

        appController = app.get<AppController>(AppController);
    });

    it("returns ok from ping without querying the database", () => {
        expect(appController.ping()).toEqual({
            status: "ok",
            service: "rideflow-api",
        });
        expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    it("returns healthy status when database responds", async () => {
        await expect(appController.health()).resolves.toEqual({
            status: "ok",
            database: "connected",
            service: "rideflow-api",
        });
        expect(prisma.$queryRaw).toHaveBeenCalled();
    });

    it("returns total user count", async () => {
        await expect(appController.getUserCount()).resolves.toEqual({ count: 42 });
        expect(prisma.user.count).toHaveBeenCalled();
    });
});
