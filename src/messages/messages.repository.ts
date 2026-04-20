import { Injectable } from '@nestjs/common';
import { DeliveryStatus, MessageType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const MESSAGE_SELECT = {
  id: true,
  chatId: true,
  content: true,
  type: true,
  fileUrl: true,
  fileName: true,
  fileSize: true,
  isEdited: true,
  isDeleted: true,
  createdAt: true,
  updatedAt: true,
  sender: { select: { id: true, username: true, avatar: true } },
  statuses: {
    select: { userId: true, status: true },
  },
} as const;

@Injectable()
export class MessagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: {
    chatId: string;
    senderId: string;
    content?: string;
    type: MessageType;
    fileUrl?: string;
    fileName?: string;
    fileSize?: number;
  }) {
    return this.prisma.message.create({
      data: {
        ...data,
        statuses: {
          create: { userId: data.senderId, status: DeliveryStatus.SENT },
        },
      },
      select: MESSAGE_SELECT,
    });
  }

  findById(id: string) {
    return this.prisma.message.findUnique({ where: { id }, select: MESSAGE_SELECT });
  }

  findByChatPaginated(chatId: string, cursor?: string, limit = 30) {
    return this.prisma.message.findMany({
      where: { chatId, isDeleted: false },
      select: MESSAGE_SELECT,
      orderBy: { createdAt: 'desc' },
      take: limit,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
  }

  edit(id: string, content: string) {
    return this.prisma.message.update({
      where: { id },
      data: { content, isEdited: true },
      select: MESSAGE_SELECT,
    });
  }

  softDelete(id: string) {
    return this.prisma.message.update({
      where: { id },
      data: { isDeleted: true, content: null, fileUrl: null, fileName: null },
      select: { id: true, chatId: true, isDeleted: true },
    });
  }

  async upsertStatus(messageId: string, userId: string, status: DeliveryStatus) {
    return this.prisma.messageStatus.upsert({
      where: { messageId_userId: { messageId, userId } },
      create: { messageId, userId, status },
      update: { status },
    });
  }

  async markChatAsRead(chatId: string, userId: string): Promise<void> {
    const unread = await this.prisma.message.findMany({
      where: {
        chatId,
        senderId: { not: userId },
        isDeleted: false,
        statuses: { none: { userId, status: DeliveryStatus.READ } },
      },
      select: { id: true },
    });

    if (!unread.length) return;

    await this.prisma.$transaction(
      unread.map((msg) =>
        this.prisma.messageStatus.upsert({
          where: { messageId_userId: { messageId: msg.id, userId } },
          create: { messageId: msg.id, userId, status: DeliveryStatus.READ },
          update: { status: DeliveryStatus.READ },
        }),
      ),
    );
  }
}
