// The newest classification per email, or NULLs if it has none.
// Join it as `e` (emails) with `c` for the classification columns.
export const LATEST_CLASSIFICATION = `
  LEFT JOIN LATERAL (
    SELECT category, requires_action, needs_review, reason, extracted,
           confidence::float8 AS confidence
      FROM email_classifications
     WHERE email_id = e.id
     ORDER BY created_at DESC
     LIMIT 1
  ) c ON true`;
