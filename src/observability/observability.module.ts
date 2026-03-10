import { Module, Global, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { LoggerService } from './logger.service';
import { MetricsService } from './metrics.service';
import { MetricsController } from './metrics.controller';
import { RequestIdMiddleware } from './middleware/request-id.middleware';

@Global()
@Module({
  controllers: [MetricsController],
  providers: [LoggerService, MetricsService],
  exports: [LoggerService, MetricsService],
})
export class ObservabilityModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
