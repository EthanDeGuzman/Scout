import { DataSource } from 'typeorm';

/** Throws unless the connected database is a test database. */
export async function assertTestDatabase(
  dataSource: DataSource,
): Promise<void> {
  const [{ name }]: { name: string }[] = await dataSource.query(
    `SELECT current_database() AS name`,
  );
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to run e2e tests against database "${name}"`);
  }
}

export async function upsertUser(
  dataSource: DataSource,
  email: string,
  displayName: string,
): Promise<string> {
  const [row]: { id: string }[] = await dataSource.query(
    `INSERT INTO users (email, display_name)
     VALUES ($1, $2)
     ON CONFLICT (email) DO UPDATE SET display_name = EXCLUDED.display_name
     RETURNING id`,
    [email, displayName],
  );
  return row.id;
}

interface SeedEmail {
  key: string;
  subject?: string;
  /** Omit for an unclassified (PENDING) email. */
  category?: string;
  requiresAction?: boolean;
  needsReview?: boolean;
}

export async function insertEmail(
  dataSource: DataSource,
  userId: string,
  email: SeedEmail,
): Promise<string> {
  const [row]: { id: string }[] = await dataSource.query(
    `INSERT INTO emails
       (user_id, graph_message_id, subject, sender_address, body_text,
        received_at, processing_status)
     VALUES ($1, $2, $3, 'sender@example.com', 'Body', now(), $4)
     RETURNING id`,
    [
      userId,
      `e2e-${email.key}`,
      email.subject ?? `Email ${email.key}`,
      email.category ? 'CLASSIFIED' : 'PENDING',
    ],
  );
  if (email.category) {
    await dataSource.query(
      `INSERT INTO email_classifications
         (email_id, source, category, requires_action, needs_review, reason)
       VALUES ($1, 'AI', $2, $3, $4, 'e2e')`,
      [
        row.id,
        email.category,
        email.requiresAction ?? false,
        email.needsReview ?? false,
      ],
    );
  }
  return row.id;
}
