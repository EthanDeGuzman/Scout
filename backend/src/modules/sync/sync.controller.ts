import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorResponseDto } from '../../common/dto/error-response.dto';
import { SyncStatusResponseDto } from './dto/sync-status-response.dto';
import { SyncService } from './sync.service';

@ApiTags('sync')
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({ summary: 'Start an Inbox sync in the background' })
  @ApiAcceptedResponse({ type: SyncStatusResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'A sync is running, or Outlook needs to be reconnected',
  })
  @ApiTooManyRequestsResponse({ type: ErrorResponseDto })
  start(@CurrentUser() userId: string): Promise<SyncStatusResponseDto> {
    return this.sync.requestSync(userId);
  }

  @Get('status')
  @ApiOperation({ summary: 'Last sync time, status and error' })
  @ApiOkResponse({ type: SyncStatusResponseDto })
  status(@CurrentUser() userId: string): Promise<SyncStatusResponseDto> {
    return this.sync.getStatus(userId);
  }
}
