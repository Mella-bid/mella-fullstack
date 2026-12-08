import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { loadConfiguration } from './config/configuration';
import { JsonLogger } from './common/logging/json-logger';

async function bootstrap() {
  const config = loadConfiguration();
  const app = await NestFactory.create(AppModule, { logger: new JsonLogger(), rawBody: true });
  configureApp(app, config);
  await app.listen(config.port, '0.0.0.0');
  new Logger('Bootstrap').log(`Mella API listening on :${config.port} (${config.nodeEnv})`);
}

bootstrap().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
