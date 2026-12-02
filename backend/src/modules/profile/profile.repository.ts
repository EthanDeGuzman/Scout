import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PutProfileRequestDto } from './dto/put-profile-request.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { ReplyTone } from '../../domain/reply-tone.enum';

const PROFILE_COLUMNS = `
  id, full_name AS "fullName", current_title AS "currentTitle",
  years_experience AS "yearsExperience", summary, skills,
  preferred_titles AS "preferredTitles",
  preferred_locations AS "preferredLocations",
  preferred_tone AS "preferredTone", updated_at AS "updatedAt"`;

@Injectable()
export class ProfileRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findByUser(userId: string): Promise<ProfileResponseDto | null> {
    const rows: ProfileResponseDto[] = await this.dataSource.query(
      `SELECT ${PROFILE_COLUMNS} FROM career_profiles WHERE user_id = $1`,
      [userId],
    );
    return rows[0] ?? null;
  }

  // One profile per user (UNIQUE user_id), so PUT is an upsert: insert the
  // first time, replace every field after that.
  async upsert(
    userId: string,
    dto: PutProfileRequestDto,
  ): Promise<ProfileResponseDto> {
    const rows: ProfileResponseDto[] = await this.dataSource.query(
      `INSERT INTO career_profiles
         (user_id, full_name, current_title, years_experience, summary,
          skills, preferred_titles, preferred_locations, preferred_tone)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (user_id) DO UPDATE SET
         full_name = EXCLUDED.full_name,
         current_title = EXCLUDED.current_title,
         years_experience = EXCLUDED.years_experience,
         summary = EXCLUDED.summary,
         skills = EXCLUDED.skills,
         preferred_titles = EXCLUDED.preferred_titles,
         preferred_locations = EXCLUDED.preferred_locations,
         preferred_tone = EXCLUDED.preferred_tone,
         updated_at = now()
       RETURNING ${PROFILE_COLUMNS}`,
      [
        userId,
        dto.fullName,
        dto.currentTitle,
        dto.yearsExperience,
        dto.summary,
        dto.skills,
        dto.preferredTitles,
        dto.preferredLocations,
        dto.preferredTone ?? ReplyTone.PROFESSIONAL,
      ],
    );
    return rows[0];
  }
}
