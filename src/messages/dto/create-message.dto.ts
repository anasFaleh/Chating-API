import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { MessageType } from '@prisma/client';

export class CreateMessageDto {
  @IsString()
  chatId: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  content?: string;

  @IsEnum(MessageType)
  type: MessageType;

  @IsOptional()
  @IsString()
  fileUrl?: string;

  @IsOptional()
  @IsString()
  fileName?: string;

  @IsOptional()
  fileSize?: number;
}
