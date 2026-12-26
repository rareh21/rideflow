import { Test, TestingModule } from "@nestjs/testing";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";
import { AuthorizationService } from "../authorization/authorization.service";

describe("UsersController", () => {
    let controller: UsersController;

    beforeEach(async () => {
        const module: TestingModule = await Test.createTestingModule({
            controllers: [UsersController],
            providers: [
                {
                    provide: UsersService,
                    useValue: {
                        listUsersForAdmin: jest.fn(),
                        findById: jest.fn(),
                        updateProfile: jest.fn(),
                        getPreferences: jest.fn(),
                        updatePreferences: jest.fn(),
                        getSavedPlaces: jest.fn(),
                        createSavedPlace: jest.fn(),
                        updateSavedPlace: jest.fn(),
                        deleteSavedPlace: jest.fn(),
                        changePassword: jest.fn(),
                        getUserRating: jest.fn(),
                    },
                },
                {
                    provide: AuthorizationService,
                    useValue: {
                        hasPermission: jest.fn().mockReturnValue(true),
                    },
                },
            ],
        }).compile();

        controller = module.get<UsersController>(UsersController);
    });

    it("should be defined", () => {
        expect(controller).toBeDefined();
    });
});
