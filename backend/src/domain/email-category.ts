export enum EmailCategory {
  JOB_OPPORTUNITY = 'JOB_OPPORTUNITY',
  INTERVIEW = 'INTERVIEW',
  APPLICATION_UPDATE = 'APPLICATION_UPDATE',
  PROFESSIONAL = 'PROFESSIONAL',
  PERSONAL = 'PERSONAL',
  NEWSLETTER = 'NEWSLETTER',
  OTHER = 'OTHER',
}

/** The only categories where job details mean anything. */
export const JOB_CATEGORIES: ReadonlySet<EmailCategory> = new Set([
  EmailCategory.JOB_OPPORTUNITY,
  EmailCategory.INTERVIEW,
  EmailCategory.APPLICATION_UPDATE,
]);
