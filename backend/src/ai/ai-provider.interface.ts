import { EmailCategory } from '../domain/email-category';
import { ReplyTone } from '../domain/reply-tone.enum';

/** Injection token. Services use @Inject(AI_PROVIDER). */
export const AI_PROVIDER = Symbol('AI_PROVIDER');

/** The parts of an email the model is allowed to see. */
export interface EmailForAI {
  subject: string;
  senderName: string;
  senderAddress: string;
  bodyText: string;
}

/** Job details pulled from the email. null = the email doesn't say. */
export interface ExtractedDetails {
  company: string | null;
  jobTitle: string | null;
  location: string | null;
  salary: string | null;
  recruiterName: string | null;
}

export interface ClassificationResult {
  category: EmailCategory;
  confidence: number;
  requiresAction: boolean;
  reason: string;
  extracted: ExtractedDetails;
  /** True when confidence is below CLASSIFICATION_REVIEW_THRESHOLD. */
  needsReview: boolean;
  modelName: string;
  promptVersion: string;
  durationMs: number;
}

/** The parts of the career profile the model is allowed to see. */
export interface ProfileForAI {
  fullName: string;
  currentTitle: string;
  yearsExperience: number;
  summary: string;
  skills: string[];
  preferredTitles: string[];
  preferredLocations: string[];
}

export interface ReplyInput {
  email: EmailForAI;
  profile: ProfileForAI;
  tone: ReplyTone;
}

export interface ReplyResult {
  body: string;
  modelName: string;
  promptVersion: string;
  durationMs: number;
}

/** up: reachable and the model is installed. */
export type AiHealth = 'up' | 'down' | 'model_missing';

export interface AIProvider {
  /** A quick check that the model can be used. Never throws. */
  checkHealth(): Promise<AiHealth>;

  /**
   * Classify one email. Throws AiUnavailableException if the model can't be
   * reached, or AiAttemptFailedException if the attempt fails (bad output, a
   * timeout or an Ollama 5xx).
   */
  classifyEmail(input: EmailForAI): Promise<ClassificationResult>;

  /**
   * Write a reply draft. Throws AiUnavailableException if the model can't be
   * reached, or AiAttemptFailedException if it keeps returning a reply that
   * fails validation, times out or gets an Ollama 5xx (a 5xx is not retried).
   */
  generateReply(input: ReplyInput): Promise<ReplyResult>;
}
