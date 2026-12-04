import { Controller, HttpCode, Param, Post, Put, Body } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorResponseDto } from '../../common/dto/error-response.dto';
import { IdParamDto } from '../../common/dto/id-param.dto';
import { GetEmailResponseDto } from '../emails/dto/get-email-response.dto';
import { ClassificationService } from './classification.service';
import { ClassifyPendingResponseDto } from './dto/classify-pending-response.dto';
import { SetCategoryRequestDto } from './dto/set-category-request.dto';

@ApiTags('emails')
@Controller('emails')
export class ClassificationController {
  constructor(private readonly classification: ClassificationService) {}

  @Post('classify-pending')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Classify all pending emails in the background, one at a time',
  })
  @ApiAcceptedResponse({ type: ClassifyPendingResponseDto })
  classifyPending(
    @CurrentUser() userId: string,
  ): Promise<ClassifyPendingResponseDto> {
    return this.classification.startPending(userId);
  }

  @Post(':id/classify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Classify (or re-classify) one email now' })
  @ApiOkResponse({ type: GetEmailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto })
  classifyOne(
    @CurrentUser() userId: string,
    @Param() dto: IdParamDto,
  ): Promise<GetEmailResponseDto> {
    return this.classification.classifyOne(userId, dto.id);
  }

  @Put(':id/category')
  @ApiOperation({ summary: "Manually correct an email's category" })
  @ApiOkResponse({ type: GetEmailResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'The email is being classified right now',
  })
  setCategory(
    @CurrentUser() userId: string,
    @Param() dto: IdParamDto,
    @Body() body: SetCategoryRequestDto,
  ): Promise<GetEmailResponseDto> {
    return this.classification.setCategory(userId, dto.id, body.category);
  }
}
