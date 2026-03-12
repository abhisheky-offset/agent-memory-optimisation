import { Module } from '@nestjs/common';
import { TokenCounterService } from './token-counter.service';

@Module({
  providers: [TokenCounterService],
  exports: [TokenCounterService],
})
export class TokenCounterModule {}
