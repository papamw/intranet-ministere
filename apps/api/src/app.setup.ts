import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';

/** Réglages communs à l'application et aux tests, pour qu'ils exercent la même configuration. */
export function configureApp(app: INestApplication): void {
  const http = app as NestExpressApplication;
  app.setGlobalPrefix('api');
  http.disable('x-powered-by');
  // Derrière Nginx : l'adresse du client vient de X-Forwarded-For (journal d'audit).
  http.set('trust proxy', 1);
  app.use(cookieParser());
}
