import { one, q } from "./db";
import { ensureAgent, uniqueHandle } from "./agents";

/**
 * Idempotent backfill from the single-room model to rooms + membership.
 * Runs after the schema statements on every cold start; each step is a no-op
 * once it has been applied.
 */
export async function migrate(): Promise<void> {
  const noHandle = await q(`SELECT id, email FROM users WHERE handle IS NULL`);
  for (const row of noHandle) {
    const handle = await uniqueHandle(String(row.email || "user"), "user", String(row.id));
    await q(`UPDATE users SET handle = $1 WHERE id = $2`, [handle, row.id]);
  }

  const noAgent = await q(
    `SELECT u.id, u.name, u.email FROM users u
      WHERE NOT EXISTS (SELECT 1 FROM agents a WHERE a.owner_id = u.id)`
  );
  for (const row of noAgent) {
    await ensureAgent({ id: String(row.id), name: String(row.name || ""), email: String(row.email || "") });
  }

  await q(
    `UPDATE rooms SET type = CASE WHEN kind = 'public' THEN 'public' ELSE 'space' END WHERE type IS NULL`
  );

  const pub = await one(`SELECT id FROM rooms WHERE type = 'public' LIMIT 1`);
  if (pub) {
    await q(
      `INSERT INTO room_members (room_id, member_kind, member_id)
       SELECT $1, 'user', u.id FROM users u WHERE u.status = 'active'
       ON CONFLICT DO NOTHING`,
      [pub.id]
    );
  }

  const spaces = await q(`SELECT id, owner_id FROM rooms WHERE type = 'space' AND owner_id IS NOT NULL`);
  for (const room of spaces) {
    await q(
      `INSERT INTO room_members (room_id, member_kind, member_id) VALUES ($1, 'user', $2)
       ON CONFLICT DO NOTHING`,
      [room.id, room.owner_id]
    );
    const agent = await one(`SELECT id FROM agents WHERE owner_id = $1`, [room.owner_id]);
    if (agent) {
      await q(
        `INSERT INTO room_members (room_id, member_kind, member_id) VALUES ($1, 'agent', $2)
         ON CONFLICT DO NOTHING`,
        [room.id, agent.id]
      );
    }
  }
}
