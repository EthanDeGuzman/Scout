export type AuthMode = 'demo' | 'microsoft'
export type OutlookStatus = 'CONNECTED' | 'NEEDS_RECONNECT' | 'NOT_CONNECTED'

export interface Me {
  id: string
  email: string
  displayName: string | null
  authMode: AuthMode
  outlookStatus: OutlookStatus
}

export interface SyncStatus {
  status: 'SUCCESS' | 'FAILED' | 'RUNNING' | 'NEVER'
  lastSyncedAt: string | null
  lastError: string | null
  lastErrorCode: string | null
}

export interface ApiErrorBody {
  error: { code: string; message: string; details: unknown }
}

export type EmailCategory =
  | 'JOB_OPPORTUNITY'
  | 'INTERVIEW'
  | 'APPLICATION_UPDATE'
  | 'PROFESSIONAL'
  | 'PERSONAL'
  | 'NEWSLETTER'
  | 'OTHER'

export type ProcessingStatus = 'PENDING' | 'PROCESSING' | 'CLASSIFIED' | 'FAILED'

export interface EmailListItem {
  id: string
  subject: string
  senderName: string | null
  senderAddress: string
  receivedAt: string
  isRead: boolean
  processingStatus: ProcessingStatus
  category: EmailCategory | null
  requiresAction: boolean | null
  needsReview: boolean | null
  confidence: number | null
}

export interface Page<T> {
  data: T[]
  page: number
  pageSize: number
  total: number
}

export interface ExtractedDetails {
  company: string | null
  jobTitle: string | null
  location: string | null
  salary: string | null
  recruiterName: string | null
}

export interface EmailDetail extends EmailListItem {
  toAddresses: string | null
  bodyText: string
  reason: string | null
  extracted: ExtractedDetails | null
  lastError: string | null
}

export interface EmailFilters {
  page: number
  category?: EmailCategory
  requiresAction?: boolean
  needsReview?: boolean
  q?: string
}