import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { trim } from '../../../common/dto/transforms';
import { ReplyTone } from '../../../domain/reply-tone.enum';

// Trims every string in an array and drops blanks, so " TypeScript " and ""
// don't end up in the profile.
const trimList = ({ value }: { value: unknown }): unknown =>
  Array.isArray(value)
    ? value
        .map((v: unknown) => (typeof v === 'string' ? v.trim() : v))
        .filter((v) => v !== '')
    : value;

export class PutProfileRequestDto {
  @ApiProperty({
    example: 'Ethan De Guzman',
    description: 'Used for the sign-off',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  fullName!: string;

  @ApiProperty({ example: 'Software Engineer' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  currentTitle!: string;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(0)
  @Max(60)
  yearsExperience!: number;

  @ApiProperty({ example: 'Backend engineer focused on Node and AWS.' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  summary!: string;

  @ApiProperty({ type: [String], example: ['TypeScript', 'NestJS'] })
  @Transform(trimList)
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  skills!: string[];

  @ApiProperty({ type: [String], example: ['Backend Engineer'] })
  @Transform(trimList)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  preferredTitles!: string[];

  @ApiProperty({ type: [String], example: ['Remote', 'Dublin'] })
  @Transform(trimList)
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  preferredLocations!: string[];

  @ApiPropertyOptional({ enum: ReplyTone, default: ReplyTone.PROFESSIONAL })
  @IsOptional()
  @IsEnum(ReplyTone)
  preferredTone?: ReplyTone;
}
