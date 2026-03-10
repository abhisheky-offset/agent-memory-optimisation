import { Injectable, OnModuleInit } from '@nestjs/common';
import * as client from 'prom-client';

@Injectable()
export class MetricsService implements OnModuleInit {
  private readonly registry: client.Registry;

  // Histograms
  readonly memoryRetrievalDuration: client.Histogram;
  readonly embeddingGenerationDuration: client.Histogram;
  readonly httpRequestDuration: client.Histogram;

  // Counters
  readonly messagesIngested: client.Counter;
  readonly summarizationsTriggered: client.Counter;
  readonly sessionCrashes: client.Counter;
  readonly toolCalls: client.Counter;

  // Gauges
  readonly activeSessions: client.Gauge;
  readonly queueSize: client.Gauge;

  constructor() {
    this.registry = new client.Registry();
    client.collectDefaultMetrics({ register: this.registry });

    this.memoryRetrievalDuration = new client.Histogram({
      name: 'memory_retrieval_duration_seconds',
      help: 'Duration of memory retrieval operations',
      labelNames: ['tier'] as const,
      registers: [this.registry],
    });

    this.embeddingGenerationDuration = new client.Histogram({
      name: 'embedding_generation_duration_seconds',
      help: 'Duration of embedding generation',
      registers: [this.registry],
    });

    this.httpRequestDuration = new client.Histogram({
      name: 'http_request_duration_seconds',
      help: 'Duration of HTTP requests',
      labelNames: ['method', 'route', 'status'] as const,
      registers: [this.registry],
    });

    this.messagesIngested = new client.Counter({
      name: 'messages_ingested_total',
      help: 'Total messages ingested',
      registers: [this.registry],
    });

    this.summarizationsTriggered = new client.Counter({
      name: 'summarizations_triggered_total',
      help: 'Total summarizations triggered',
      registers: [this.registry],
    });

    this.sessionCrashes = new client.Counter({
      name: 'session_crashes_total',
      help: 'Total session crashes detected',
      registers: [this.registry],
    });

    this.toolCalls = new client.Counter({
      name: 'tool_calls_total',
      help: 'Total tool calls',
      labelNames: ['tool_name', 'status'] as const,
      registers: [this.registry],
    });

    this.activeSessions = new client.Gauge({
      name: 'active_sessions',
      help: 'Number of currently active sessions',
      registers: [this.registry],
    });

    this.queueSize = new client.Gauge({
      name: 'bullmq_queue_size',
      help: 'Current queue sizes',
      labelNames: ['queue_name'] as const,
      registers: [this.registry],
    });
  }

  onModuleInit() {
    // Metrics are ready
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  getContentType(): string {
    return this.registry.contentType;
  }
}
