import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AiInvalidOutputException } from '../../ai/ai-invalid-output.exception';
import { AI_PROVIDER } from '../../ai/ai-provider.interface';
import type { AIProvider } from '../../ai/ai-provider.interface';
import { ProfileRepository } from '../profile/profile.repository';
import { DraftsRepository } from './drafts.repository';
import { DraftDto } from './dto/draft-response.dto';
import { GenerateDraftRequestDto } from './dto/generate-draft-request.dto';
import { UpdateDraftRequestDto } from './dto/update-draft-request.dto';

@Injectable()
export class DraftsService {
  constructor(
    private readonly repo: DraftsRepository,
    private readonly profiles: ProfileRepository,
    @Inject(AI_PROVIDER) private readonly ai: AIProvider,
  ) {}

  /** Each call writes a new draft; earlier ones are kept. */
  async generate(
    userId: string,
    emailId: string,
    dto: GenerateDraftRequestDto,
  ): Promise<DraftDto> {
    const email = await this.repo.findEmailForAI(userId, emailId);
    if (!email) throw new NotFoundException('Email not found');

    const profile = await this.profiles.findByUser(userId);
    if (!profile) {
      throw new ConflictException(
        'Create a career profile first (PUT /profile)',
      );
    }

    const tone = dto.tone ?? profile.preferredTone;

    let result;
    try {
      result = await this.ai.generateReply({ email, profile, tone });
    } catch (err) {
      // AiUnavailableException passes through as a 503. Bad output becomes a
      // 502 with a fixed message, so no email text can leak into the error.
      if (err instanceof AiInvalidOutputException) {
        throw new BadGatewayException(
          'The AI could not produce a valid reply. Try again.',
        );
      }
      throw err;
    }

    return this.repo.create(userId, emailId, {
      tone,
      generatedBody: result.body,
      modelName: result.modelName,
      promptVersion: result.promptVersion,
      durationMs: result.durationMs,
    });
  }

  async listForEmail(userId: string, emailId: string): Promise<DraftDto[]> {
    if (!(await this.repo.emailExists(userId, emailId))) {
      throw new NotFoundException('Email not found');
    }
    return this.repo.findByEmail(userId, emailId);
  }

  async update(
    userId: string,
    id: string,
    dto: UpdateDraftRequestDto,
  ): Promise<DraftDto> {
    const draft = await this.repo.updateEditedBody(userId, id, dto.editedBody);
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }
}
