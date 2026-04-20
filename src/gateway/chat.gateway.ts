import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { UseFilters, UseGuards, UsePipes, ValidationPipe } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { DeliveryStatus } from '@prisma/client';
import { WsExceptionFilter } from '../common/filters/ws-exception.filter';
import { WsAuthGuard } from '../common/guards/ws-auth.guard';
import { MessagesService } from '../messages/messages.service';
import { UsersRepository } from '../users/users.repository';
import { ChatsRepository } from '../chats/chats.repository';
import { CreateMessageDto } from '../messages/dto/create-message.dto';
import { EditMessageDto } from '../messages/dto/edit-message.dto';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';

interface AuthSocket extends Socket {
  user: JwtPayload;
}

@WebSocketGateway({
  cors: { origin: '*', credentials: true },
  namespace: '/chat',
  transports: ['websocket', 'polling'],
})
@UseFilters(WsExceptionFilter)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  // userId -> Set of socketIds
  private readonly onlineUsers = new Map<string, Set<string>>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    private readonly messagesService: MessagesService,
    private readonly usersRepo: UsersRepository,
    private readonly chatsRepo: ChatsRepository,
  ) {}

  // ─── Connection Lifecycle ─────────────────────────────────────────────────

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.split(' ')[1];

      if (!token) {
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify<JwtPayload>(token, {
        secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      });

      (client as AuthSocket).user = payload;

      // Track online sockets
      if (!this.onlineUsers.has(payload.sub)) {
        this.onlineUsers.set(payload.sub, new Set());
      }
      this.onlineUsers.get(payload.sub)!.add(client.id);

      // Join personal room for direct targeting
      await client.join(`user:${payload.sub}`);

      // Join all user's chat rooms
      const chats = await this.chatsRepo.findUserChats(payload.sub, undefined, 200);
      await Promise.all(chats.map((c) => client.join(`chat:${c.id}`)));

      // Mark online if first connection
      if (this.onlineUsers.get(payload.sub)!.size === 1) {
        await this.usersRepo.setOnlineStatus(payload.sub, true);
        this.server.emit('user:online', { userId: payload.sub });
      }
    } catch {
      client.disconnect();
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const user = (client as AuthSocket).user;
    if (!user) return;

    const sockets = this.onlineUsers.get(user.sub);
    if (sockets) {
      sockets.delete(client.id);
      if (sockets.size === 0) {
        this.onlineUsers.delete(user.sub);
        await this.usersRepo.setOnlineStatus(user.sub, false);
        this.server.emit('user:offline', { userId: user.sub, lastSeen: new Date() });
      }
    }
  }

  // ─── Messaging ────────────────────────────────────────────────────────────

  @SubscribeMessage('message:send')
  @UseGuards(WsAuthGuard)
  async handleSendMessage(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() dto: CreateMessageDto,
  ) {
    const message = await this.messagesService.createMessage(client.user.sub, dto);

    // Broadcast to all chat members
    this.server.to(`chat:${dto.chatId}`).emit('message:new', message);

    // Mark as delivered for online members (except sender)
    const room = this.server.sockets.adapter.rooms.get(`chat:${dto.chatId}`);
    if (room) {
      for (const socketId of room) {
        const memberSocket = this.server.sockets.sockets.get(socketId) as AuthSocket | undefined;
        if (memberSocket?.user && memberSocket.user.sub !== client.user.sub) {
          await this.messagesService.markAsDelivered(message.id, memberSocket.user.sub);
          this.server.to(`user:${memberSocket.user.sub}`).emit('message:delivered', {
            messageId: message.id,
            chatId: dto.chatId,
          });
        }
      }
    }

    return message;
  }

  @SubscribeMessage('message:edit')
  @UseGuards(WsAuthGuard)
  async handleEditMessage(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() body: { messageId: string } & EditMessageDto,
  ) {
    const updated = await this.messagesService.editMessage(body.messageId, client.user.sub, {
      content: body.content,
    });
    this.server.to(`chat:${updated.chatId}`).emit('message:edited', updated);
    return updated;
  }

  @SubscribeMessage('message:delete')
  @UseGuards(WsAuthGuard)
  async handleDeleteMessage(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() body: { messageId: string },
  ) {
    const deleted = await this.messagesService.deleteMessage(body.messageId, client.user.sub);
    this.server.to(`chat:${deleted.chatId}`).emit('message:deleted', {
      messageId: deleted.id,
      chatId: deleted.chatId,
    });
    return deleted;
  }

  // ─── Read Receipts ────────────────────────────────────────────────────────

  @SubscribeMessage('messages:read')
  @UseGuards(WsAuthGuard)
  async handleMarkRead(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() body: { chatId: string },
  ) {
    await this.messagesService.markChatAsRead(body.chatId, client.user.sub);
    this.server.to(`chat:${body.chatId}`).emit('messages:read', {
      chatId: body.chatId,
      userId: client.user.sub,
      timestamp: new Date(),
    });
  }

  // ─── Typing Indicators ────────────────────────────────────────────────────

  @SubscribeMessage('typing:start')
  @UseGuards(WsAuthGuard)
  handleTypingStart(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() body: { chatId: string },
  ) {
    (client as Socket).to(`chat:${body.chatId}`).emit('typing:start', {
      chatId: body.chatId,
      userId: client.user.sub,
      username: client.user.username,
    });
  }

  @SubscribeMessage('typing:stop')
  @UseGuards(WsAuthGuard)
  handleTypingStop(
    @ConnectedSocket() client: AuthSocket,
    @MessageBody() body: { chatId: string },
  ) {
    (client as Socket).to(`chat:${body.chatId}`).emit('typing:stop', {
      chatId: body.chatId,
      userId: client.user.sub,
    });
  }

  // ─── Group Room Management ────────────────────────────────────────────────

  async notifyUserJoinedChat(userId: string, chatId: string): Promise<void> {
    const userSockets = this.server.sockets.adapter.rooms.get(`user:${userId}`);
    if (userSockets) {
      for (const socketId of userSockets) {
        const socket = this.server.sockets.sockets.get(socketId);
        if (socket) await socket.join(`chat:${chatId}`);
      }
    }
    this.server.to(`chat:${chatId}`).emit('chat:member_joined', { chatId, userId });
  }

  async notifyUserLeftChat(userId: string, chatId: string): Promise<void> {
    const userSockets = this.server.sockets.adapter.rooms.get(`user:${userId}`);
    if (userSockets) {
      for (const socketId of userSockets) {
        const socket = this.server.sockets.sockets.get(socketId);
        if (socket) socket.leave(`chat:${chatId}`);
      }
    }
    this.server.to(`chat:${chatId}`).emit('chat:member_left', { chatId, userId });
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  isUserOnline(userId: string): boolean {
    return this.onlineUsers.has(userId);
  }
}
