import { Controller, Get, UseGuards } from "@nestjs/common";
import { SkipThrottle } from "@nestjs/throttler";
import { UserRole } from "@prisma/client";
import { PrismaService } from "./prisma/prisma.service";
import { JwtAuthGuard } from "./auth/guards/jwt-auth.guard";
import { RolesGuard } from "./auth/guards/roles.guard";
import { Roles } from "./auth/decorators/roles.decorator";

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) { }

  @SkipThrottle()
  @Get("ping")
  ping() {
    return {
      status: "ok",
      service: "rideflow-api",
    };
  }

  @SkipThrottle()
  @Get("health")
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;

    return {
      status: "ok",
      database: "connected",
      service: "rideflow-api",
    };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @Get("users/count")
  async getUserCount() {
    const count = await this.prisma.user.count();

    return {
      count,
    };
  }
}