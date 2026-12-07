import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { AUTH_COOKIE } from './auth/auth.constants';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const config = app.get(ConfigService);

  // Development: the Vite dev server proxies /api, so the app is same-origin there too.
  // CORS is only opened for APP_ORIGIN as a fallback for direct cross-origin dev access.
  if (config.get('NODE_ENV') !== 'production') {
    app.enableCors({ origin: config.getOrThrow<string>('APP_ORIGIN'), credentials: true });
    const doc = new DocumentBuilder()
      .setTitle('WorkOps API')
      .setDescription('Multi-company work order management. Log in via POST /api/auth/login; the JWT is set as an HTTP-only cookie.')
      .setVersion('1.0')
      .addCookieAuth(AUTH_COOKIE)
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
  }

  const port = config.getOrThrow<number>('PORT');
  await app.listen(port);
  Logger.log(`API listening on http://localhost:${port}/api`, 'Bootstrap');
}

void bootstrap();
