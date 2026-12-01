import { INestApplication, VersioningType } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppConfig } from './config/configuration';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { createValidationPipe } from './common/validation';
import { requestLogger } from './common/logging/request-logger.middleware';
import { originCheck } from './common/origin-check.middleware';

/** Shared by main.ts and the e2e tests so tests run against the real HTTP configuration. */
export function configureApp(app: INestApplication, config: AppConfig) {
  const http = app as NestExpressApplication;
  if (config.trustProxy > 0) http.set('trust proxy', config.trustProxy);
  http.disable('x-powered-by');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(requestLogger);
  app.use(cookieParser());
  app.use(originCheck(config.corsOrigins));
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-Request-Id', 'X-Mella-Lang'],
    maxAge: 600,
  });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
}
