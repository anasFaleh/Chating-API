import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DeliveryStatus, MessageType } from '@prisma/client';
import { MessagesRepository } from './messages.repository';
import { ChatsRepository } from '../chats/chats.repository';
import { CreateMessageDto } from './dto/create-message.dto';
import { EditMessageDto } from './dto/edit-message.dto';

@Injectable()
export class MessagesService {
  constructor(
    private readonly messagesRepo: MessagesRepository,
    private readonly chatsRepo: ChatsRepository,
  ) {}

  async createMessage(userId: string, dto: CreateMessageDto) {
    const member = await this.chatsRepo.findMember(dto.chatId, userId);
    if (!member) throw new ForbiddenException('Not a member of this chat');

    if (dto.type === MessageType.TEXT && !dto.content?.trim()) {
      throw new BadRequestException('Text message requires content');
    }
    if (dto.type !== MessageType.TEXT && !dto.fileUrl) {
      throw new BadRequestException('File/image message requires fileUrl');
    }

    const message = await this.messagesRepo.create({
      chatId: dto.chatId,
      senderId: userId,
      content: dto.content,
      type: dto.type,
      fileUrl: dto.fileUrl,
      fileName: dto.fileName,
      fileSize: dto.fileSize,
    });

    return message;
  }

  async getMessages(chatId: string, userId: string, cursor?: string, limit = 30) {
    const member = await this.chatsRepo.findMember(chatId, userId);
    if (!member) throw new ForbiddenException('Not a member of this chat');

    const messages = await this.messagesRepo.findByChatPaginated(chatId, cursor, Math.min(limit, 100));
    return {
      messages,
      nextCursor: messages.length === limit ? messages[messages.length - 1].id : null,
    };
  }

  async editMessage(messageId: string, userId: string, dto: EditMessageDto) {
    const message = await this.messagesRepo.findById(messageId);
    if (!message) throw new NotFoundException('Message not found');
    if (message.isDeleted) throw new BadRequestException('Cannot edit deleted message');
    if (message.sender.id !== userId) throw new ForbiddenException('Not your message');
    if (message.type !== MessageType.TEXT) throw new BadRequestException('Only text messages can be edited');

    return this.messagesRepo.edit(messageId, dto.content);
  }

  async deleteMessage(messageId: string, userId: string) {
    const message = await this.messagesRepo.findById(messageId);
    if (!message) throw new NotFoundException('Message not found');
    if (message.isDeleted) throw new BadRequestException('Message already deleted');
    if (message.sender.id !== userId) throw new ForbiddenException('Not your message');

    return this.messagesRepo.softDelete(messageId);
  }

  async markAsDelivered(messageId: string, userId: string) {
    const message = await this.messagesRepo.findById(messageId);
    if (!message) return;
    if (message.sender.id === userId) return;
    return this.messagesRepo.upsertStatus(messageId, userId, DeliveryStatus.DELIVERED);
  }

  async markChatAsRead(chatId: string, userId: string) {
    await this.messagesRepo.markChatAsRead(chatId, userId);
  }
}
