import { Injectable } from '@nestjs/common';
import { ChatMemberRole, ChatType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const MEMBER_SELECT = {
  id: true,
  role: true,
  joinedAt: true,
  user: {
    select: { id: true, username: true, avatar: true, isOnline: true, lastSeen: true },
  },
} as const;

const CHAT_SELECT = {
  id: true,
  type: true,
  name: true,
  description: true,
  avatar: true,
  createdAt: true,
  updatedAt: true,
  members: { select: MEMBER_SELECT },
} as const;

@Injectable()
export class ChatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findExistingDirect(userAId: string, userBId: string) {
    return this.prisma.chat.findFirst({
      where: {
        type: ChatType.DIRECT,
        AND: [
          { members: { some: { userId: userAId } } },
          { members: { some: { userId: userBId } } },
        ],
      },
      select: CHAT_SELECT,
    });
  }

  async createDirect(userAId: string, userBId: string) {
    return this.prisma.chat.create({
      data: {
        type: ChatType.DIRECT,
        members: {
          createMany: {
            data: [
              { userId: userAId, role: ChatMemberRole.MEMBER },
              { userId: userBId, role: ChatMemberRole.MEMBER },
            ],
          },
        },
      },
      select: CHAT_SELECT,
    });
  }

  async createGroup(creatorId: string, name: string, description: string | undefined, memberIds: string[]) {
    const uniqueMembers = [...new Set([...memberIds, creatorId])];
    return this.prisma.chat.create({
      data: {
        type: ChatType.GROUP,
        name,
        description,
        members: {
          createMany: {
            data: uniqueMembers.map((uid) => ({
              userId: uid,
              role: uid === creatorId ? ChatMemberRole.ADMIN : ChatMemberRole.MEMBER,
            })),
          },
        },
      },
      select: CHAT_SELECT,
    });
  }

  findById(id: string) {
    return this.prisma.chat.findUnique({ where: { id }, select: CHAT_SELECT });
  }

  findUserChats(userId: string, cursor?: string, limit = 20) {
    return this.prisma.chat.findMany({
      where: { members: { some: { userId } } },
      select: {
        ...CHAT_SELECT,
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            content: true,
            type: true,
            createdAt: true,
            sender: { select: { id: true, username: true } },
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
  }

  updateGroup(id: string, data: { name?: string; description?: string; avatar?: string }) {
    return this.prisma.chat.update({ where: { id }, data, select: CHAT_SELECT });
  }

  async deleteGroup(id: string): Promise<void> {
    await this.prisma.chat.delete({ where: { id } });
  }

  findMember(chatId: string, userId: string) {
    return this.prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId, userId } },
    });
  }

  addMember(chatId: string, userId: string) {
    return this.prisma.chatMember.create({
      data: { chatId, userId, role: ChatMemberRole.MEMBER },
      select: MEMBER_SELECT,
    });
  }

  async removeMember(chatId: string, userId: string): Promise<void> {
    await this.prisma.chatMember.delete({
      where: { chatId_userId: { chatId, userId } },
    });
  }

  promoteMember(chatId: string, userId: string, role: ChatMemberRole) {
    return this.prisma.chatMember.update({
      where: { chatId_userId: { chatId, userId } },
      data: { role },
    });
  }
}
