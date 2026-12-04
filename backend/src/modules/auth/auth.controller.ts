import {
  Controller,
  Get,
  HttpCode,
  Logger,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { safeEqual } from '../../common/crypto/safe-equal';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorResponseDto } from '../../common/dto/error-response.dto';
import { Public } from '../../common/decorators/public.decorator';
import { EnvironmentVariables } from '../../config/env.validation';
import { AuthService } from './auth.service';
import { MeResponseDto } from './dto/me-response.dto';
import {
  destroySession,
  regenerateSession,
  saveSession,
  SESSION_COOKIE_NAME,
} from './session';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  @Public()
  @Get('microsoft/login')
  @ApiOperation({ summary: 'Redirect to Microsoft sign-in' })
  @ApiResponse({
    status: 302,
    description: 'Redirects to the Microsoft sign-in page',
  })
  @ApiNotFoundResponse({
    type: ErrorResponseDto,
    description: 'Microsoft sign-in is not enabled (demo mode)',
  })
  async login(@Req() req: Request, @Res() res: Response): Promise<void> {
    this.auth.assertMicrosoftMode();
    const { url, state, codeVerifier } = await this.auth.beginLogin();
    req.session.oauth = { state, codeVerifier };
    await saveSession(req);
    res.redirect(url);
  }

  @Public()
  @Get('microsoft/callback')
  @ApiOperation({ summary: 'OAuth callback. Redirects to the frontend' })
  @ApiResponse({
    status: 302,
    description:
      'Redirects to the frontend. A failed or refused sign-in adds ?login=failed or ?login=denied',
  })
  @ApiNotFoundResponse({
    type: ErrorResponseDto,
    description: 'Microsoft sign-in is not enabled (demo mode)',
  })
  async callback(
    @Query('code') code: unknown,
    @Query('state') state: unknown,
    @Query('error') error: unknown,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    this.auth.assertMicrosoftMode();

    // Take the saved values out first, so each login attempt can be used once.
    const pending = req.session.oauth;
    delete req.session.oauth;

    if (
      !pending ||
      typeof state !== 'string' ||
      !safeEqual(state, pending.state)
    ) {
      // A browser navigation, so land on the frontend, not on a JSON error.
      this.logger.warn('Sign-in callback rejected: invalid state');
      res.redirect(this.frontendUrl('failed'));
      return;
    }
    if (typeof error === 'string') {
      // The user said no, or Microsoft refused. Show nothing from the query.
      res.redirect(this.frontendUrl('denied'));
      return;
    }
    if (typeof code !== 'string' || code === '') {
      this.logger.warn('Sign-in callback rejected: missing code');
      res.redirect(this.frontendUrl('failed'));
      return;
    }

    // Same here: a failure must land on the frontend, not on a raw JSON page.
    let userId: string;
    try {
      userId = await this.auth.completeLogin(code, pending.codeVerifier);
    } catch (failure) {
      this.logger.warn(
        `Sign-in failed: ${failure instanceof Error ? failure.message : 'unknown error'}`,
      );
      res.redirect(this.frontendUrl('failed'));
      return;
    }

    await regenerateSession(req); // new session id after login
    req.session.userId = userId;
    await saveSession(req);
    res.redirect(this.frontendUrl());
  }

  @Get('me')
  @ApiOperation({ summary: 'Current user and Outlook connection status' })
  @ApiOkResponse({ type: MeResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  me(@CurrentUser() userId: string): Promise<MeResponseDto> {
    return this.auth.getMe(userId);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'End the session' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await destroySession(req);
    res.clearCookie(SESSION_COOKIE_NAME);
  }

  @Post('microsoft/disconnect')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete the stored Microsoft tokens' })
  disconnect(@CurrentUser() userId: string): Promise<void> {
    return this.auth.disconnect(userId);
  }

  private frontendUrl(login?: string): string {
    const url = new URL(this.config.get('FRONTEND_URL', { infer: true }));
    if (login) url.searchParams.set('login', login);
    return url.toString();
  }
}
