import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function buildDocument(app: INestApplication) {
  const cfg = new DocumentBuilder()
    .setTitle('ApplyXpert API')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, cfg);
}

export function setupOpenApi(app: INestApplication) {
  SwaggerModule.setup('api/docs', app, buildDocument(app), { jsonDocumentUrl: 'api/docs-json' });
}
