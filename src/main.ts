import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import * as OpenApiValidator from 'express-openapi-validator';
import * as express from 'express';
import { join } from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use(
    OpenApiValidator.middleware({
      apiSpec: join(__dirname, '..', 'openapi', 'marketplace.yaml'),
      validateRequests: true,
      validateResponses: false,
      ignoreUndocumented: true,
    }),
  );

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
}
bootstrap();
