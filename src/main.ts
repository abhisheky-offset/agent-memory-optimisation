import { NestFactory, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import {
  ClassSerializerInterceptor,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
  });
  const configService = app.get(ConfigService);

  // Enable CORS for frontend development
  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(
    new ClassSerializerInterceptor(app.get(Reflector)),
    new ResponseTransformInterceptor(),
  );

  // Swagger / OpenAPI setup
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Mem_RAG — Memory-Optimized RAG API')
    .setDescription(
      'A NestJS service that manages AI agent conversations with tiered memory ' +
        '(STM → Summarization → Vector/Embedding), token-budget awareness, and ' +
        'session orchestration. Backed by PostgreSQL, Redis, pgvector, and BullMQ.',
    )
    .setVersion('1.0.0')
    .addTag('Conversations', 'Create and manage conversations and messages')
    .addTag('Memory', 'Retrieve assembled context and trigger summarization')
    .addTag('Agent Sessions', 'Lifecycle management for AI agent sessions')
    .addTag('Health', 'Liveness and readiness probes for PostgreSQL and Redis')
    .addTag('Metrics', 'Prometheus-compatible metrics endpoint')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document, {
    customSiteTitle: 'Mem_RAG API Docs',
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'list',
      filter: true,
      tagsSorter: 'alpha',
      operationsSorter: 'method',
    },
  });

  const port = configService.get<number>('app.port', 3000);
  await app.listen(port);
  Logger.log(`Application running on port ${port}`, 'Bootstrap');
  Logger.log(
    `Swagger docs available at http://localhost:${port}/api/docs`,
    'Bootstrap',
  );
}
bootstrap();
