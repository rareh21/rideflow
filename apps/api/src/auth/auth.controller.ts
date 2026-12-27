import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { AuthService } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { ForgotPasswordDto } from "./dto/forgot-password.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import type { AuthUser } from "./types/auth-user.type";
import { CurrentUser } from "./decorators/current-user.decorator";
import { RolesGuard } from "./guards/roles.guard";
import { UserRole } from "@prisma/client";
import { Roles } from "./decorators/roles.decorator";

@Controller("auth")
export class AuthController {
    constructor(private readonly authService: AuthService) { }

    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post("register")
    register(@Body() dto: RegisterDto) {
        return this.authService.register(dto);
    }

    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post("login")
    login(@Body() dto: LoginDto) {
        return this.authService.login(dto);
    }

    @Throttle({ default: { limit: 20, ttl: 60_000 } })
    @Post("refresh")
    refresh(@Body() dto: RefreshTokenDto) {
        return this.authService.refresh(dto.refreshToken);
    }

    @Throttle({ default: { limit: 5, ttl: 60_000 } })
    @Post("forgot-password")
    forgotPassword(@Body() dto: ForgotPasswordDto) {
        return this.authService.requestPasswordReset(dto.email);
    }

    @Throttle({ default: { limit: 10, ttl: 60_000 } })
    @Post("reset-password")
    resetPassword(@Body() dto: ResetPasswordDto) {
        return this.authService.resetPassword(dto.token, dto.password);
    }


    @Get("me")
    @UseGuards(JwtAuthGuard)
    me(@CurrentUser() user: AuthUser) {
        return this.authService.getCurrentUser(user.userId);
    }

    @Get("driver-test")
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.DRIVER)
    driverTest() {
        return {
            message: "Driver access granted",
        };
    }

    @Get("admin-test")
    @UseGuards(JwtAuthGuard, RolesGuard)
    @Roles(UserRole.ADMIN)
    adminTest() {
        return {
            message: "Admin authorization successful",
        };
    }

    @Post('logout')
    @UseGuards(JwtAuthGuard)
    async logout(@CurrentUser() user: AuthUser) {
        return this.authService.logout(user.userId);
    }
}