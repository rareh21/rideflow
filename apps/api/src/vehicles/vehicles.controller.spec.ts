import { Test, TestingModule } from "@nestjs/testing";
import { VehiclesController } from "./vehicles.controller";
import { VehiclesService } from "./vehicles.service";

describe("VehiclesController", () => {
    let controller: VehiclesController;

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [VehiclesController],
            providers: [
                {
                    provide: VehiclesService,
                    useValue: {
                        create: jest.fn(),
                        getMyVehicle: jest.fn(),
                        updateMyVehicle: jest.fn(),
                    },
                },
            ],
        }).compile();

        controller = module.get<VehiclesController>(VehiclesController);
    });

    it("should be defined", () => {
        expect(controller).toBeDefined();
    });
});
