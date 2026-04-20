import { forwardRef, Module } from '@nestjs/common';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';
import { MessagesRepository } from './messages.repository';
import { ChatsModule } from '../chats/chats.module';
import { GatewayModule } from '../gateway/gateway.module';

@Module({
  imports: [ChatsModule, forwardRef(() => GatewayModule)],
  controllers: [MessagesController],
  providers: [MessagesService, MessagesRepository],
  exports: [MessagesService],
})
export class MessagesModule {}
