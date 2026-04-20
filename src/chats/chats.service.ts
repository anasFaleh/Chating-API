import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatMemberRole, ChatType } from '@prisma/client';
import { ChatsRepository } from './chats.repository';
import { CreateDirectChatDto } from './dto/create-direct-chat.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';

@Injectable()
export class ChatsService {
  constructor(private readonly chatsRepo: ChatsRepository) {}

  async createDirectChat(userId: string, dto: CreateDirectChatDto) {
    if (userId === dto.targetUserId) {
      throw new BadRequestException('Cannot create chat with yourself');
    }

    const existing = await this.chatsRepo.findExistingDirect(userId, dto.targetUserId);
    if (existing) return existing;

    return this.chatsRepo.createDirect(userId, dto.targetUserId);
  }

  createGroup(userId: string, dto: CreateGroupDto) {
    return this.chatsRepo.createGroup(userId, dto.name, dto.description, dto.memberIds);
  }

  getUserChats(userId: string, cursor?: string, limit?: number) {
    return this.chatsRepo.findUserChats(userId, cursor, limit);
  }

  async getChatById(chatId: string, userId: string) {
    const chat = await this.chatsRepo.findById(chatId);
    if (!chat) throw new NotFoundException('Chat not found');
    this.assertMember(chat, userId);
    return chat;
  }

  async updateGroup(chatId: string, userId: string, dto: UpdateGroupDto) {
    const chat = await this.chatsRepo.findById(chatId);
    if (!chat) throw new NotFoundException('Chat not found');
    if (chat.type !== ChatType.GROUP) throw new BadRequestException('Not a group chat');
    this.assertAdmin(chat, userId);
    return this.chatsRepo.updateGroup(chatId, dto);
  }

  async deleteGroup(chatId: string, userId: string): Promise<void> {
    const chat = await this.chatsRepo.findById(chatId);
    if (!chat) throw new NotFoundException('Chat not found');
    if (chat.type !== ChatType.GROUP) throw new BadRequestException('Not a group chat');
    this.assertAdmin(chat, userId);
    await this.chatsRepo.deleteGroup(chatId);
  }

  async addMember(chatId: string, requesterId: string, targetUserId: string) {
    const chat = await this.chatsRepo.findById(chatId);
    if (!chat) throw new NotFoundException('Chat not found');
    if (chat.type !== ChatType.GROUP) throw new BadRequestException('Not a group chat');
    this.assertAdmin(chat, requesterId);

    const alreadyMember = await this.chatsRepo.findMember(chatId, targetUserId);
    if (alreadyMember) throw new BadRequestException('User already in group');

    return this.chatsRepo.addMember(chatId, targetUserId);
  }

  async removeMember(chatId: string, requesterId: string, targetUserId: string): Promise<void> {
    const chat = await this.chatsRepo.findById(chatId);
    if (!chat) throw new NotFoundException('Chat not found');
    if (chat.type !== ChatType.GROUP) throw new BadRequestException('Not a group chat');

    const requester = chat.members.find((m) => m.user.id === requesterId);
    if (!requester) throw new ForbiddenException('Not a member');

    // Member can leave themselves; admin can remove anyone
    if (requesterId !== targetUserId && requester.role !== ChatMemberRole.ADMIN) {
      throw new ForbiddenException('Only admins can remove other members');
    }

    await this.chatsRepo.removeMember(chatId, targetUserId);
  }

  async promoteMember(chatId: string, requesterId: string, targetUserId: string, role: ChatMemberRole) {
    const chat = await this.chatsRepo.findById(chatId);
    if (!chat) throw new NotFoundException('Chat not found');
    this.assertAdmin(chat, requesterId);
    const member = await this.chatsRepo.findMember(chatId, targetUserId);
    if (!member) throw new NotFoundException('Member not found');
    return this.chatsRepo.promoteMember(chatId, targetUserId, role);
  }

  private assertMember(chat: { members: { user: { id: string } }[] }, userId: string): void {
    const isMember = chat.members.some((m) => m.user.id === userId);
    if (!isMember) throw new ForbiddenException('Not a member of this chat');
  }

  private assertAdmin(chat: { members: { user: { id: string }; role: ChatMemberRole }[] }, userId: string): void {
    const member = chat.members.find((m) => m.user.id === userId);
    if (!member) throw new ForbiddenException('Not a member of this chat');
    if (member.role !== ChatMemberRole.ADMIN) throw new ForbiddenException('Admin access required');
  }
}
