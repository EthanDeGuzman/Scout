import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MicrosoftAccountStatus } from './microsoft-account-status.enum';

export interface MicrosoftAccountRow {
  homeAccountId: string;
  encryptedTokenCache: string;
  status: MicrosoftAccountStatus;
}

@Injectable()
export class MicrosoftAccountsRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async find(userId: string): Promise<MicrosoftAccountRow | null> {
    const rows: MicrosoftAccountRow[] = await this.dataSource.query(
      `SELECT home_account_id AS "homeAccountId",
              encrypted_token_cache AS "encryptedTokenCache",
              status
         FROM microsoft_accounts
        WHERE user_id = $1`,
      [userId],
    );
    return rows[0] ?? null;
  }

  /** The user who already connected this Microsoft account, if any. */
  async findUserId(homeAccountId: string): Promise<string | null> {
    const rows: { userId: string }[] = await this.dataSource.query(
      `SELECT user_id AS "userId" FROM microsoft_accounts WHERE home_account_id = $1`,
      [homeAccountId],
    );
    return rows[0]?.userId ?? null;
  }

  /** First connection, or a reconnect: replaces the cache and clears the reconnect flag. */
  async upsert(
    userId: string,
    homeAccountId: string,
    encryptedTokenCache: string,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      // A different Microsoft account on the same user: the old delta link
      // belongs to the old mailbox, so start over.
      await manager.query(
        `UPDATE sync_state SET delta_link = NULL
          WHERE user_id = $1
            AND EXISTS (SELECT 1 FROM microsoft_accounts
                         WHERE user_id = $1 AND home_account_id <> $2)`,
        [userId, homeAccountId],
      );
      await manager.query(
        `INSERT INTO microsoft_accounts (user_id, home_account_id, encrypted_token_cache)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE
            SET home_account_id = EXCLUDED.home_account_id,
                encrypted_token_cache = EXCLUDED.encrypted_token_cache,
                status = 'CONNECTED',
                updated_at = now()`,
        [userId, homeAccountId, encryptedTokenCache],
      );
    });
  }

  /** Saves a refreshed cache. Does nothing if the account was disconnected meanwhile. */
  async saveCache(userId: string, encryptedTokenCache: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE microsoft_accounts
          SET encrypted_token_cache = $2, updated_at = now()
        WHERE user_id = $1`,
      [userId, encryptedTokenCache],
    );
  }

  async markNeedsReconnect(userId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE microsoft_accounts
          SET status = 'NEEDS_RECONNECT', updated_at = now()
        WHERE user_id = $1`,
      [userId],
    );
  }

  async delete(userId: string): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM microsoft_accounts WHERE user_id = $1`,
      [userId],
    );
  }

  /** Users whose Outlook login works. Interval sync only visits these. */
  async findConnectedUserIds(): Promise<string[]> {
    const rows: { userId: string }[] = await this.dataSource.query(
      `SELECT user_id AS "userId" FROM microsoft_accounts WHERE status = 'CONNECTED'`,
    );
    return rows.map((row) => row.userId);
  }
}
