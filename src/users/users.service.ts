import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepo: UsersRepository,
    private readonly prisma: PrismaService,
  ) {}

  async getProfile(id: string) {
    const user = await this.usersRepo.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateProfile(id: string, dto: UpdateProfileDto) {
    if (dto.username) {
      const conflict = await this.prisma.user.findFirst({
        where: { username: dto.username, NOT: { id } },
      });
      if (conflict) throw new ConflictException('Username already taken');
    }
    return this.usersRepo.update(id, dto);
  }

  search(query: string, limit = 20) {
    return this.usersRepo.search(query, Math.min(limit, 50));
  }

  getByUsername(username: string) {
    return this.usersRepo.findByUsername(username);
  }
}
