import {
  Body,
  Controller,
  Delete,
  forwardRef,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { v4 as uuidv4 } from 'uuid';
import { MessageType } from '@prisma/client';
import { MessagesService } from './messages.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtPayload } from '../auth/interfaces/jwt-payload.interface';
import { CreateMessageDto } from './dto/create-message.dto';
import { EditMessageDto } from './dto/edit-message.dto';
import { PaginationDto } from './dto/pagination.dto';
import { ChatGateway } from '../gateway/chat.gateway';

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.doc', '.docx', '.zip'];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

@Controller()
@UseGuards(JwtAuthGuard)
export class MessagesController {
  constructor(
    private readonly messagesService: MessagesService,
    @Inject(forwardRef(() => ChatGateway)) private readonly chatGateway: ChatGateway,
  ) {}

  @Get('chats/:chatId/messages')
  getMessages(
    @Param('chatId') chatId: string,
    @CurrentUser() user: JwtPayload,
    @Query() pagination: PaginationDto,
  ) {
    return this.messagesService.getMessages(
      chatId,
      user.sub,
      pagination.cursor,
      pagination.limit ? +pagination.limit : 30,
    );
  }

  @Post('messages')
  async sendMessage(@CurrentUser() user: JwtPayload, @Body() dto: CreateMessageDto) {
    const message = await this.messagesService.createMessage(user.sub, dto);
    this.chatGateway.server.to(`chat:${dto.chatId}`).emit('message:new', message);
    return message;
  }

  @Post('messages/upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (_req, file, cb) => {
          const ext = extname(file.originalname).toLowerCase();
          cb(null, `${uuidv4()}${ext}`);
        },
      }),
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_req, file, cb) => {
        const ext = extname(file.originalname).toLowerCase();
        if (!ALLOWED_EXTENSIONS.includes(ext)) {
          cb(new Error(`File type ${ext} not allowed`), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  uploadFile(@UploadedFile() file: Express.Multer.File) {
    return {
      fileUrl: `/uploads/${file.filename}`,
      fileName: file.originalname,
      fileSize: file.size,
      mimeType: file.mimetype,
    };
  }

  @Patch('messages/:messageId')
  editMessage(
    @Param('messageId') messageId: string,
    @CurrentUser() user: JwtPayload,
    @Body() dto: EditMessageDto,
  ) {
    return this.messagesService.editMessage(messageId, user.sub, dto);
  }

  @Delete('messages/:messageId')
  @HttpCode(HttpStatus.OK)
  deleteMessage(@Param('messageId') messageId: string, @CurrentUser() user: JwtPayload) {
    return this.messagesService.deleteMessage(messageId, user.sub);
  }

  @Post('chats/:chatId/messages/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markAsRead(@Param('chatId') chatId: string, @CurrentUser() user: JwtPayload) {
    return this.messagesService.markChatAsRead(chatId, user.sub);
  }
}
