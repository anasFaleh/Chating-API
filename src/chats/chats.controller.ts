import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ChatMemberRole } from '@prisma/client';
import { ChatsService } from './chats.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { CreateDirectChatDto } from './dto/create-direct-chat.dto';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { AddMemberDto } from './dto/add-member.dto';

@Controller('chats')
@UseGuards(JwtAuthGuard)
export class ChatsController {
  constructor(private readonly chatsService: ChatsService) {}

  @Get()
  getUserChats(
    @CurrentUser() user: JwtPayload,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.chatsService.getUserChats(user.sub, cursor, limit ? +limit : 20);
  }

  @Post('direct')
  createDirect(@CurrentUser() user: JwtPayload, @Body() dto: CreateDirectChatDto) {
    return this.chatsService.createDirectChat(user.sub, dto);
  }

  @Post('groups')
  createGroup(@CurrentUser() user: JwtPayload, @Body() dto: CreateGroupDto) {
    return this.chatsService.createGroup(user.sub, dto);
  }

  @Get(':chatId')
  getChat(@Param('chatId') chatId: string, @CurrentUser() user: JwtPayload) {
    return this.chatsService.getChatById(chatId, user.sub);
  }

  @Patch(':chatId')
  updateGroup(
    @Param('chatId') chatId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateGroupDto,
  ) {
    return this.chatsService.updateGroup(chatId, user.sub, dto);
  }

  @Delete(':chatId')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteGroup(@Param('chatId') chatId: string, @CurrentUser() user: JwtPayload) {
    return this.chatsService.deleteGroup(chatId, user.sub);
  }

  @Post(':chatId/members')
  addMember(
    @Param('chatId') chatId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: AddMemberDto,
  ) {
    return this.chatsService.addMember(chatId, user.sub, dto.userId);
  }

  @Delete(':chatId/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeMember(
    @Param('chatId') chatId: string,
    @Param('userId') userId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.chatsService.removeMember(chatId, user.sub, userId);
  }

  @Patch(':chatId/members/:userId/role')
  promoteMembers(
    @Param('chatId') chatId: string,
    @Param('userId') userId: string,
    @CurrentUser() user: JwtPayload,
    @Body('role') role: ChatMemberRole,
  ) {
    return this.chatsService.promoteMember(chatId, user.sub, userId, role);
  }
}
