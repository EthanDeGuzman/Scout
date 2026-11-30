import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorResponseDto } from '../../common/dto/error-response.dto';
import { ProfileResponseDto } from './dto/profile-response.dto';
import { PutProfileRequestDto } from './dto/put-profile-request.dto';
import { ProfileService } from './profile.service';

@ApiTags('profile')
@Controller('profile')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Get the career profile' })
  @ApiOkResponse({ type: ProfileResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  get(@CurrentUser() userId: string): Promise<ProfileResponseDto> {
    return this.profile.get(userId);
  }

  @Put()
  @ApiOperation({ summary: 'Create or replace the career profile' })
  @ApiOkResponse({ type: ProfileResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  put(
    @CurrentUser() userId: string,
    @Body() body: PutProfileRequestDto,
  ): Promise<ProfileResponseDto> {
    return this.profile.put(userId, body);
  }
}
