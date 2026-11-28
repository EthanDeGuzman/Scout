import { EmailCategory } from '../modules/emails/email-category.enum';
import { EmailForAI, ExtractedDetails } from './ai-provider.interface';

/** The only categories where job details mean anything. */
export const JOB_CATEGORIES: ReadonlySet<EmailCategory> = new Set([
  EmailCategory.JOB_OPPORTUNITY,
  EmailCategory.INTERVIEW,
  EmailCategory.APPLICATION_UPDATE,
]);

const NO_DETAILS: ExtractedDetails = {
  company: null,
  jobTitle: null,
  location: null,
  salary: null,
  recruiterName: null,
};

/**
 * Drops job details for any category that isn't about a job, such as a
 * friend's email or a job-board alert, whatever the model returned.
 */
export function keepJobDetailsOnly(
  category: EmailCategory,
  extracted: ExtractedDetails,
): ExtractedDetails {
  return JOB_CATEGORIES.has(category) ? extracted : { ...NO_DETAILS };
}

/**
 * Sets any extracted value to null if it doesn't appear in the email
 * (case-insensitive). Stops the model inventing company names and the like.
 */
export function groundExtraction(
  extracted: ExtractedDetails,
  email: EmailForAI,
): ExtractedDetails {
  const haystack =
    `${email.subject}\n${email.senderName}\n${email.senderAddress}\n${email.bodyText}`.toLowerCase();

  const keep = (value: string | null | undefined): string | null => {
    const trimmed = value?.trim();
    return trimmed && haystack.includes(trimmed.toLowerCase()) ? trimmed : null;
  };

  return {
    company: keep(extracted.company),
    jobTitle: keep(extracted.jobTitle),
    location: keep(extracted.location),
    salary: keep(extracted.salary),
    recruiterName: keep(extracted.recruiterName),
  };
}
