import { Controller, Delete, HttpCode, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import { destroySession, SESSION_COOKIE_NAME } from './session';

@ApiTags('auth')
@Controller('me')
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete the user and all their data' })
  async remove(
    @CurrentUser() userId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.deleteAccount(userId);
    await destroySession(req);
    res.clearCookie(SESSION_COOKIE_NAME);
  }
}
