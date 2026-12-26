import { Test, TestingModule } from "@nestjs/testing";
import { VehiclesService } from "./vehicles.service";
import { PrismaService } from "../prisma/prisma.service";

describe("VehiclesService", () => {
    let service: VehiclesService;

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            providers: [
                VehiclesService,
                {
                    provide: PrismaService,
                    useValue: {
                        driver: { findUnique: jest.fn() },
                        vehicle: {
                            findUnique: jest.fn(),
                            create: jest.fn(),
                            update: jest.fn(),
                        },
                    },
                },
            ],
        }).compile();

        service = module.get<VehiclesService>(VehiclesService);
    });

    it("should be defined", () => {
        expect(service).toBeDefined();
    });
});
