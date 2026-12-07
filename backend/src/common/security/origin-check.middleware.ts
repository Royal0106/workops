import { ForbiddenException, Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NextFunction, Request, Response } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence-in-depth. The auth cookie is already SameSite=Strict; additionally, any
 * state-changing request that carries an Origin header must come from APP_ORIGIN.
 * (Non-browser clients such as curl/Supertest send no Origin header and are not affected;
 * they cannot ride on a victim's cookies anyway.)
 */
@Injectable()
export class OriginCheckMiddleware implements NestMiddleware {
  private readonly allowedOrigin: string;

  constructor(config: ConfigService) {
    this.allowedOrigin = config.getOrThrow<string>('APP_ORIGIN');
  }

  use(req: Request, _res: Response, next: NextFunction): void {
    const origin = req.headers.origin;
    if (!SAFE_METHODS.has(req.method) && origin) {
      const selfOrigin = `${req.protocol}://${req.get('host')}`;
      if (origin !== this.allowedOrigin && origin !== selfOrigin) {
        throw new ForbiddenException('Cross-origin request rejected');
      }
    }
    next();
  }
}
