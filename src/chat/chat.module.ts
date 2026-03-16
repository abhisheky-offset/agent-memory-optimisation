import { Module } from '@nestjs/common';
import { ConversationModule } from '../conversation/conversation.module';
import { MemoryModule } from '../memory/memory.module';
import { TokenCounterModule } from '../token-counter/token-counter.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { STMModule } from '../stm/stm.module';
import { RouterModule } from '../router/router.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [
    ConversationModule,
    MemoryModule,
    TokenCounterModule,
    EmbeddingModule,
    STMModule,
    RouterModule,
  ],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
