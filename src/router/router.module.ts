import { Module } from '@nestjs/common';
import { ConditionalRouterService } from './conditional-router.service';

@Module({
  providers: [ConditionalRouterService],
  exports: [ConditionalRouterService],
})
export class RouterModule {}
