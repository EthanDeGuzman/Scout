import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface UserRow {
  id: string;
  email: string;
  displayName: string | null;
}

@Injectable()
export class UsersRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Finds the user by email or creates one. Returns the user id. */
  async upsertUser(email: string, displayName: string | null): Promise<string> {
    const rows: { id: string }[] = await this.dataSource.query(
      `INSERT INTO users (email, display_name)
       VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE
          SET display_name = COALESCE(EXCLUDED.display_name, users.display_name),
              updated_at = now()
       RETURNING id`,
      [email, displayName],
    );
    return rows[0].id;
  }

  async findUser(userId: string): Promise<UserRow | null> {
    const rows: UserRow[] = await this.dataSource.query(
      `SELECT id, email, display_name AS "displayName" FROM users WHERE id = $1`,
      [userId],
    );
    return rows[0] ?? null;
  }

  /**
   * Deletes the user and every login session they hold, on any browser.
   * The user delete cascades to everything they own, including the token
   * cache. One transaction, so a failure never logs them out and keeps the data.
   */
  async deleteUser(userId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM session WHERE sess->>'userId' = $1`, [
        userId,
      ]);
      await manager.query(`DELETE FROM users WHERE id = $1`, [userId]);
    });
  }
}
