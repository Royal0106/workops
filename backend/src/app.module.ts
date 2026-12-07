import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module';
import { AllExceptionsFilter } from './common/filters/prisma-exception.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { OriginCheckMiddleware } from './common/security/origin-check.middleware';
import { CompaniesModule } from './companies/companies.module';
import { validateEnv } from './config/env.validation';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthController } from './health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { PropertiesModule } from './properties/properties.module';
import { UsersModule } from './users/users.module';
import { WorkOrdersModule } from './work-orders/work-orders.module';

// In production the React build is copied next to the API (see Dockerfile) and served
// from the same origin: Browser -> NestJS (React + /api) -> PostgreSQL.
const FRONTEND_DIST = process.env.FRONTEND_DIST ?? join(__dirname, '..', 'public');

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    ThrottlerModule.forRoot({
      errorMessage: 'Too many requests. Please try again later.',
      throttlers: [{ ttl: minutes(1), limit: 200 }],
    }),
    ...(existsSync(join(FRONTEND_DIST, 'index.html'))
      ? [ServeStaticModule.forRoot({ rootPath: FRONTEND_DIST, exclude: ['/api{/*path}'] })]
      : []),
    PrismaModule,
    AuthModule,
    CompaniesModule,
    UsersModule,
    CustomersModule,
    PropertiesModule,
    WorkOrdersModule,
    DashboardModule,
  ],
  controllers: [HealthController],
  providers: [
    // Throttle first, then authenticate and check roles.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginCheckMiddleware).forRoutes('{*path}');
  }
}
