import { Module } from '@nestjs/common';
import { STMService } from './stm.service';

@Module({
  providers: [STMService],
  exports: [STMService],
})
export class STMModule {}
