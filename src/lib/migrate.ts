import { one, q } from "./db";
import { uniqueHandle } from "./agents";
import { hashPassword, normalizeUsername } from "./passwords";
import { newId } from "./ids";

/**
 * Idempotent backfill. Runs once per instance after the schema statements:
 *  - owner role becomes admin
 *  - every user gets a handle and a username
 *  - every row in `agents` becomes a real agent account (kind = 'agent') and its
 *    rooms/messages move to that account, so permissions are membership only
 *  - the admin account exists (mohamed / 555555) if the site has no admin yet
 */
export async function migrate(): Promise<void> {
  await q(`UPDATE users SET role = 'admin' WHERE role = 'owner'`);
  await q(`UPDATE users SET kind = 'user' WHERE kind IS NULL OR kind = ''`);

  // Usernames and handles for accounts created before this model.
  const bare = await q(`SELECT id, email, name, handle, username FROM users WHERE username IS NULL OR username = ''`);
  for (const row of bare) {
    const fromEmail = String(row.email || "").split("@")[0] || String(row.name || "");
    const base = normalizeUsername(fromEmail) || "member";
    let candidate = base;
    for (let i = 0; i < 200; i += 1) {
      const taken = await one(`SELECT id FROM users WHERE lower(username) = $1 AND id <> $2`, [candidate, row.id]);
      if (!taken) break;
      candidate = `${base}${i + 2}`;
    }
    await q(`UPDATE users SET username = $1 WHERE id = $2`, [candidate, row.id]);
    if (!row.handle) {
      await q(`UPDATE users SET handle = $1 WHERE id = $2`, [candidate, row.id]);
    }
  }

  // Legacy agents become accounts of their own.
  const legacy = await q(
    `SELECT a.id, a.name, a.handle, a.owner_id FROM agents a
      WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.id = a.id)`
  );
  for (const agent of legacy) {
    const username = normalizeUsername(String(agent.handle || "")) || `agent-${String(agent.id).slice(0, 6)}`;
    const clash = await one(`SELECT id FROM users WHERE lower(username) = $1`, [username]);
    const accountId = newId();
    if (!clash) {
      await q(
        `INSERT INTO users (id, name, username, handle, kind, role, email)
         VALUES ($1, $2, $3, $4, 'agent', 'member', NULL)`,
        [accountId, agent.name || username, username, username]
      );
      await q(
        `INSERT INTO room_members (room_id, member_kind, member_id)
         SELECT room_id, 'user', $1 FROM room_members WHERE member_kind = 'agent' AND member_id = $2
         ON CONFLICT DO NOTHING`,
        [accountId, agent.id]
      );
      await q(`DELETE FROM room_members WHERE member_kind = 'agent' AND member_id = $1`, [agent.id]);
      await q(`UPDATE messages SET author_id = $1 WHERE author_kind = 'agent' AND author_id = $2`, [
        accountId,
        agent.id,
      ]);
    }
  }

  // Agents are accounts now: they are created by the admin, never generated here.

  // The shared room holds everybody.
  const pub = await one(`SELECT id FROM rooms WHERE type = 'public' LIMIT 1`);
  if (pub) {
    await q(
      `INSERT INTO room_members (room_id, member_kind, member_id)
       SELECT $1, 'user', u.id FROM users u WHERE u.status = 'active'
       ON CONFLICT DO NOTHING`,
      [pub.id]
    );
  }

  // The admin account for Mohamed (username mohamed, role admin). Created once;
  // an existing account with that username is promoted, never re-passworded.
  const named = await one(`SELECT id FROM users WHERE lower(username) = 'mohamed'`);
  if (named) {
    await q(`UPDATE users SET role = 'admin', kind = 'user', status = 'active' WHERE id = $1`, [named.id]);
  } else {
    const adminId = newId();
    await q(
      `INSERT INTO users (id, name, username, handle, kind, role, email, password_hash)
       VALUES ($1, $2, 'mohamed', 'mohamed', 'user', 'admin', NULL, $3)`,
      [adminId, "محمد فيصل", hashPassword("555555")]
    );
    await q(
      `INSERT INTO room_members (room_id, user_id, member_kind) VALUES ($1, $2, 'user') ON CONFLICT DO NOTHING`,
      [pub?.id, adminId]
    );
  }
}
