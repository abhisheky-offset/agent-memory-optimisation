import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  HealthCheckService,
  HealthCheck,
  TypeOrmHealthIndicator,
  HealthCheckResult,
} from '@nestjs/terminus';
import { RedisHealthIndicator } from './redis-health.indicator';
import { ResponseUtil } from '../common/interfaces/api-response.interface';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  @Get()
  @HealthCheck()
  @ApiOperation({ summary: 'Overall health check (PostgreSQL + Redis)' })
  async check() {
    const result = await this.health.check([
      () => this.db.pingCheck('postgres'),
      () => this.redis.isHealthy('redis'),
    ]);
    return ResponseUtil.success(result, 'All services are healthy');
  }

  @Get('db')
  @HealthCheck()
  @ApiOperation({ summary: 'PostgreSQL health check' })
  async checkDb() {
    const result = await this.health.check([() => this.db.pingCheck('postgres')]);
    return ResponseUtil.success(result, 'Database is healthy');
  }

  @Get('redis')
  @HealthCheck()
  @ApiOperation({ summary: 'Redis health check' })
  async checkRedis() {
    const result = await this.health.check([() => this.redis.isHealthy('redis')]);
    return ResponseUtil.success(result, 'Redis is healthy');
  }
}
