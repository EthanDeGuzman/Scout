import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SyncStatusResponseDto } from './dto/sync-status-response.dto';

const FOLDER = 'inbox';

@Injectable()
export class SyncRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async find(userId: string): Promise<SyncStatusResponseDto | null> {
    const rows: SyncStatusResponseDto[] = await this.dataSource.query(
      `SELECT last_status AS "status", last_synced_at AS "lastSyncedAt",
              last_error AS "lastError", last_error_code AS "lastErrorCode"
         FROM sync_state
        WHERE user_id = $1 AND folder = $2`,
      [userId, FOLDER],
    );
    return rows[0] ?? null;
  }

  /**
   * Marks the sync RUNNING unless one is already running. Returns the saved
   * delta link, or null when someone else holds the sync (no row comes back).
   */
  async tryStart(userId: string): Promise<{ deltaLink: string | null } | null> {
    const rows: { deltaLink: string | null }[] = await this.dataSource.query(
      `INSERT INTO sync_state (user_id, folder, last_status)
       VALUES ($1, $2, 'RUNNING')
       ON CONFLICT (user_id, folder) DO UPDATE
          SET last_status = 'RUNNING', last_error = NULL,
              last_error_code = NULL, updated_at = now()
        WHERE sync_state.last_status <> 'RUNNING'
       RETURNING delta_link AS "deltaLink"`,
      [userId, FOLDER],
    );
    return rows[0] ?? null;
  }

  async markSuccess(userId: string, deltaLink: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE sync_state
          SET delta_link = $3, last_synced_at = now(), last_status = 'SUCCESS',
              last_error = NULL, last_error_code = NULL, updated_at = now()
        WHERE user_id = $1 AND folder = $2`,
      [userId, FOLDER, deltaLink],
    );
  }

  /** Keeps the delta link, so the next run can pick up from the last good state. */
  async markFailed(
    userId: string,
    message: string,
    code: string,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE sync_state
          SET last_status = 'FAILED', last_error = $3, last_error_code = $4,
              updated_at = now()
        WHERE user_id = $1 AND folder = $2`,
      [userId, FOLDER, message, code],
    );
  }

  async clearDeltaLink(userId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE sync_state SET delta_link = NULL, updated_at = now()
        WHERE user_id = $1 AND folder = $2`,
      [userId, FOLDER],
    );
  }

  /** On startup: a sync cannot be running in a process that just started. */
  async resetInterrupted(): Promise<void> {
    await this.dataSource.query(
      `UPDATE sync_state
          SET last_status = 'FAILED', last_error = 'Interrupted by a restart',
              last_error_code = 'INTERRUPTED', updated_at = now()
        WHERE last_status = 'RUNNING'`,
    );
  }
}
