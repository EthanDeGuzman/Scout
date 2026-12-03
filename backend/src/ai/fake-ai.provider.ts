import { Injectable } from '@nestjs/common';
import { EmailCategory } from '../domain/email-category';
import {
  AIProvider,
  AiHealth,
  ClassificationResult,
  EmailForAI,
  ReplyInput,
  ReplyResult,
} from './ai-provider.interface';

/** Test double: classifies by keyword, instantly, with no model involved. */
@Injectable()
export class FakeAIProvider implements AIProvider {
  checkHealth(): Promise<AiHealth> {
    return Promise.resolve('up');
  }

  classifyEmail(input: EmailForAI): Promise<ClassificationResult> {
    const text = `${input.subject} ${input.bodyText}`.toLowerCase();

    const category = text.includes('interview')
      ? EmailCategory.INTERVIEW
      : text.includes('unsubscribe')
        ? EmailCategory.NEWSLETTER
        : text.includes('role') || text.includes('opening')
          ? EmailCategory.JOB_OPPORTUNITY
          : EmailCategory.OTHER;

    return Promise.resolve({
      category,
      confidence: 0.9,
      requiresAction: category !== EmailCategory.NEWSLETTER,
      reason: 'fake classification',
      extracted: {
        company: null,
        jobTitle: null,
        location: null,
        salary: null,
        recruiterName: null,
      },
      needsReview: false,
      modelName: 'fake',
      promptVersion: 'fake_v1',
      durationMs: 0,
    });
  }

  generateReply(input: ReplyInput): Promise<ReplyResult> {
    const { email, profile, tone } = input;
    const first = email.senderName.split(' ')[0] || 'there';

    return Promise.resolve({
      body:
        `Hi ${first},\n\n` +
        `Thank you for your email about "${email.subject}". ` +
        `I will get back to you shortly. (${tone.toLowerCase()} reply)\n\n` +
        `Best regards,\n${profile.fullName}`,
      modelName: 'fake',
      promptVersion: 'fake_reply_v1',
      durationMs: 0,
    });
  }
}
