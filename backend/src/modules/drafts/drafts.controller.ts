import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorResponseDto } from '../../common/dto/error-response.dto';
import { IdParamDto } from '../../common/dto/id-param.dto';
import { DraftsService } from './drafts.service';
import { DraftDto } from './dto/draft-response.dto';
import { GenerateDraftRequestDto } from './dto/generate-draft-request.dto';
import { UpdateDraftRequestDto } from './dto/update-draft-request.dto';

@ApiTags('drafts')
@Controller()
export class DraftsController {
  constructor(private readonly drafts: DraftsService) {}

  @Post('emails/:id/drafts')
  @ApiOperation({ summary: 'Generate a reply draft for an email' })
  @ApiCreatedResponse({ type: DraftDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiBadGatewayResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  generate(
    @CurrentUser() userId: string,
    @Param() params: IdParamDto,
    @Body() body: GenerateDraftRequestDto,
  ): Promise<DraftDto> {
    return this.drafts.generate(userId, params.id, body);
  }

  @Get('emails/:id/drafts')
  @ApiOperation({ summary: 'List drafts for an email, newest first' })
  @ApiOkResponse({ type: [DraftDto] })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser() userId: string,
    @Param() params: IdParamDto,
  ): Promise<DraftDto[]> {
    return this.drafts.listForEmail(userId, params.id);
  }

  @Patch('drafts/:id')
  @ApiOperation({ summary: 'Save your edited text for a draft' })
  @ApiOkResponse({ type: DraftDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser() userId: string,
    @Param() params: IdParamDto,
    @Body() body: UpdateDraftRequestDto,
  ): Promise<DraftDto> {
    return this.drafts.update(userId, params.id, body);
  }
}
