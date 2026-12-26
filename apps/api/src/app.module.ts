import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from './auth/auth.module';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';
import { DriversModule } from './drivers/drivers.module'; 
import { VehiclesModule } from './vehicles/vehicles.module';
import { UsersModule } from './users/users.module';
import { RidesModule } from "./rides/rides.module";
import { AuthorizationModule } from "./authorization/authorization.module";
import { LocationsModule } from "./locations/locations.module";
import { PaymentModule } from "./payment/payment.module";
import { DriverLocationModule } from "./modules/driver-location/driver-location.module";

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 120,
      },
    ]),
    PrismaModule,
    AuthModule,
    DriversModule,
    VehiclesModule,
    UsersModule,
    RidesModule,
    AuthorizationModule,
    LocationsModule,
    PaymentModule,
    DriverLocationModule,
  ],
  controllers: [AppController, UsersController],
  providers: [
    AppService,
    UsersService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class  AppModule {}