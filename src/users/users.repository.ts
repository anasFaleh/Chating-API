import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

const USER_PUBLIC_SELECT = {
  id: true,
  email: true,
  username: true,
  role: true,
  avatar: true,
  isOnline: true,
  lastSeen: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: USER_PUBLIC_SELECT,
    });
  }

  findByUsername(username: string) {
    return this.prisma.user.findUnique({
      where: { username },
      select: USER_PUBLIC_SELECT,
    });
  }

  search(query: string, limit: number) {
    return this.prisma.user.findMany({
      where: {
        OR: [
          { username: { contains: query, mode: 'insensitive' } },
          { email: { contains: query, mode: 'insensitive' } },
        ],
      },
      select: USER_PUBLIC_SELECT,
      take: limit,
    });
  }

  update(id: string, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id },
      data: dto,
      select: USER_PUBLIC_SELECT,
    });
  }

  setOnlineStatus(id: string, isOnline: boolean) {
    return this.prisma.user.update({
      where: { id },
      data: { isOnline, lastSeen: isOnline ? undefined : new Date() },
    });
  }
}
