import { ApiProperty } from '@nestjs/swagger';

export class ClassifyPendingResponseDto {
  @ApiProperty({
    description: 'Pending emails waiting when the background batch started',
  })
  pending!: number;
}
