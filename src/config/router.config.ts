import { registerAs } from '@nestjs/config';

export const routerConfig = registerAs('router', () => ({
  confidenceThreshold: parseFloat(
    process.env.ROUTER_CONFIDENCE_THRESHOLD ?? '0.6',
  ),
}));
