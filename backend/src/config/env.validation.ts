import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsNotEmpty,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateIf,
  validateSync,
} from 'class-validator';
import { AuthMode } from './auth-mode.enum';
import { NodeEnv } from './node-env.enum';
/** 0 turns interval sync off. Anything else must be at least this many minutes. */
export const MIN_SYNC_INTERVAL_MINUTES = 5;

export class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV!: NodeEnv;

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT!: number;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32)
  SESSION_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  TOKEN_ENCRYPTION_KEY!: string;

  @IsEnum(AuthMode)
  AUTH_MODE!: AuthMode;

  @IsUrl({ require_tld: false, require_protocol: true })
  OLLAMA_BASE_URL!: string;

  @IsString()
  @IsNotEmpty()
  OLLAMA_MODEL!: string;

  @IsInt()
  @Min(1000)
  OLLAMA_TIMEOUT_MS!: number;

  @IsNumber()
  @Min(0)
  @Max(1)
  CLASSIFICATION_REVIEW_THRESHOLD!: number;

  /** Names a file in src/ai/prompts/. The pattern also blocks path tricks. */
  @IsString()
  @Matches(/^classify_v\d+$/)
  CLASSIFY_PROMPT_VERSION: string = 'classify_v5';

  /** Names a file in src/ai/prompts/. The pattern also blocks path tricks. */
  @IsString()
  @Matches(/^reply_v\d+$/)
  REPLY_PROMPT_VERSION: string = 'reply_v2';

  @ValidateIf((o: EnvironmentVariables) => o.AUTH_MODE === AuthMode.MICROSOFT)
  @IsString()
  @IsNotEmpty()
  MS_CLIENT_ID!: string;

  @ValidateIf((o: EnvironmentVariables) => o.AUTH_MODE === AuthMode.MICROSOFT)
  @IsString()
  @IsNotEmpty()
  MS_CLIENT_SECRET!: string;

  /**
   * Personal accounts only. Users are matched by the email Graph returns, and
   * in a work tenant that field is not verified, so other tenants are refused.
   */
  @ValidateIf((o: EnvironmentVariables) => o.AUTH_MODE === AuthMode.MICROSOFT)
  @Matches(/^https:\/\/login\.microsoftonline\.com\/consumers\/?$/, {
    message: 'MS_AUTHORITY must be https://login.microsoftonline.com/consumers',
  })
  MS_AUTHORITY!: string;

  /** Needed in demo mode too: isSecureCookie reads it to decide on `secure`. */
  @IsUrl({ require_tld: false, require_protocol: true })
  MS_REDIRECT_URI!: string;

  @IsUrl({ require_tld: false, require_protocol: true })
  FRONTEND_URL!: string;

  @IsInt()
  @Min(1)
  SYNC_LOOKBACK_DAYS!: number;

  /** 0 = manual sync only. Otherwise at least MIN_SYNC_INTERVAL_MINUTES. */
  @ValidateIf((o: EnvironmentVariables) => o.SYNC_INTERVAL_MINUTES !== 0)
  @IsInt()
  @Min(MIN_SYNC_INTERVAL_MINUTES)
  SYNC_INTERVAL_MINUTES!: number;
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    const messages = errors.map(
      (e) => `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
    );
    throw new Error(`Invalid environment variables:\n${messages.join('\n')}`);
  }

  return validatedConfig;
}
