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