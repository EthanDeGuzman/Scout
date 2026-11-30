import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { DashboardService } from './dashboard.service';
import { DashboardSummaryResponseDto } from './dto/dashboard-summary-response.dto';

@ApiTags('dashboard')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Job-hunting figures for the dashboard' })
  @ApiOkResponse({ type: DashboardSummaryResponseDto })
  getSummary(
    @CurrentUser() userId: string,
  ): Promise<DashboardSummaryResponseDto> {
    return this.dashboard.getSummary(userId);
  }
}
