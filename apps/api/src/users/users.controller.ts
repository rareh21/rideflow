import {
	Body,
	Controller,
	Get,
	Patch,
	UseGuards,
	Request,
	Post,
	Delete,
	Param,
	Query,
} from "@nestjs/common";
import { UserRole } from "@prisma/client";

import { UsersService } from "./users.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import type { AuthUser } from "../auth/types/auth-user.type";
import { UpdatePreferencesDto } from "./dto/update-preferences.dto";
import { CreateSavedPlaceDto } from "./dto/create-saved-place.dto";
import { UpdateSavedPlaceDto } from "./dto/update-saved-place.dto";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { AdminUsersQueryDto } from "./dto/admin-users-query.dto";
import { RequirePermission } from "../authorization/require-permission.decorator";
import { PermissionsGuard } from "../authorization/permissions.guard";
import { Permissions } from "../authorization/permissions";

@Controller("users")
@UseGuards(JwtAuthGuard)
export class UsersController {
	constructor(
		private readonly usersService: UsersService,
	) { }

	@Get()
	@UseGuards(RolesGuard)
	@Roles(UserRole.ADMIN)
	listUsersForAdmin(@Query() query: AdminUsersQueryDto) {
		return this.usersService.listUsersForAdmin(query);
	}

	@Get("me")
	getProfile(@CurrentUser() user: AuthUser) {
		return this.usersService.findById(user.userId);
	}

	@Patch("me")
	updateMe(
		@Request() req: any,
		@Body() dto: UpdateProfileDto,
	) {
		return this.usersService.updateProfile(
			req.user.userId,
			dto,
		);
	}

	@UseGuards(
		JwtAuthGuard,
		PermissionsGuard,
	)
	@RequirePermission(
		Permissions.ACCOUNT_NOTIFICATIONS_MANAGE,
	)
	@Get("me/preferences")
	getPreferences(@Request() req: any) {
		return this.usersService.getPreferences(
			req.user.userId,
		);
	}

	@UseGuards(
		JwtAuthGuard,
		PermissionsGuard,
	)
	@RequirePermission(
		Permissions.ACCOUNT_NOTIFICATIONS_MANAGE,
	)
	@Patch("me/preferences")
	updatePreferences(
		@Request() req: any,
		@Body() dto: UpdatePreferencesDto,
	) {
		return this.usersService.updatePreferences(
			req.user.userId,
			dto,
		);
	}

	@UseGuards(
		JwtAuthGuard,
		PermissionsGuard,
	)
	@RequirePermission(
		Permissions.RIDER_SAVED_PLACES_VIEW,
	)
	@Get("me/saved-places")
	@RequirePermission(Permissions.RIDER_SAVED_PLACES_VIEW)
	async getSavedPlaces(
		@CurrentUser() user: AuthUser,
	) {
		return this.usersService.getSavedPlaces(user.userId);
	}

	@UseGuards(
		JwtAuthGuard,
		PermissionsGuard,
	)
	@RequirePermission(
		Permissions.RIDER_SAVED_PLACES_VIEW,
	)
	@Post("me/saved-places")
	async createSavedPlace(
		@CurrentUser() user: AuthUser,
		@Body() dto: CreateSavedPlaceDto,
	) {
		return this.usersService.createSavedPlace(
			user.userId,
			dto,
		);
	}

	@UseGuards(
		JwtAuthGuard,
		PermissionsGuard,
	)
	@RequirePermission(
		Permissions.RIDER_SAVED_PLACES_VIEW,
	)
	@Patch("me/saved-places/:placeId")
	async updateSavedPlace(
		@CurrentUser() user: AuthUser,
		@Param("placeId") placeId: string,
		@Body() dto: UpdateSavedPlaceDto,
	) {
		return this.usersService.updateSavedPlace(
			user.userId,
			placeId,
			dto,
		);
	}

	@UseGuards(
		JwtAuthGuard,
		PermissionsGuard,
	)
	@RequirePermission(
		Permissions.RIDER_SAVED_PLACES_VIEW,
	)
	@Delete("me/saved-places/:placeId")
	async deleteSavedPlace(
		@CurrentUser() user: AuthUser,
		@Param("placeId") placeId: string,
	) {
		return this.usersService.deleteSavedPlace(
			user.userId,
			placeId,
		);
	}

	@Patch("me/security/password")
	async changePassword(
		@CurrentUser() user: AuthUser,
		@Body() dto: ChangePasswordDto,
	) {
		return this.usersService.changePassword(
			user.userId,
			dto,
		);
	}

	@Get(":id/rating")
	async getUserRating(
		@CurrentUser() user: AuthUser,
		@Param("id") id: string,
	) {
		const targetUserId = id === "me" ? user.userId : id;
		return this.usersService.getUserRating(targetUserId);
	}
}