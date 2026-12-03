import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({ example: 'ok' })
  status!: 'ok';

  @ApiProperty({ example: 'up' })
  database!: 'up';

  @ApiProperty({
    enum: ['up', 'down', 'model_missing'],
    example: 'up',
    description:
      'Ollama status. It never changes the HTTP status: Scout still works without it.',
  })
  ai!: 'up' | 'down' | 'model_missing';
}
