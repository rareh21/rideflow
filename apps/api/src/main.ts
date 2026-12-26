import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { getAllowedCorsOrigins } from './config/cors';
import { validateRequiredEnv } from './config/env';

async function bootstrap() {
    validateRequiredEnv();
    const app = await NestFactory.create(AppModule, { rawBody: true });
    app.enableShutdownHooks();
    app.use(helmet());
    app.enableCors({
        origin: getAllowedCorsOrigins(),
        credentials: true,
    });
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
        }),
    );
    await app.listen(process.env.PORT ?? 4000);
}
bootstrap();
