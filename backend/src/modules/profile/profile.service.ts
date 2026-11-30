import { Injectable, NotFoundException } from '@nestjs/common';
import { PutProfileRequestDto } from './dto/put-profile-request.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { ProfileRepository } from './profile.repository';

@Injectable()
export class ProfileService {
  constructor(private readonly repo: ProfileRepository) {}

  async get(userId: string): Promise<ProfileResponseDto> {
    const profile = await this.repo.findByUser(userId);
    if (!profile) throw new NotFoundException('Career profile not found');
    return profile;
  }

  put(userId: string, dto: PutProfileRequestDto): Promise<ProfileResponseDto> {
    return this.repo.upsert(userId, dto);
  }
}
