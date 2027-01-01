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
  await q(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS assignee text`);
  await q(`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS due_date date`);

  await q(`CREATE TABLE IF NOT EXISTS reviews (
    id text PRIMARY KEY,
    title text NOT NULL,
    target text,
    note text,
    requested_by text,
    reviewer text,
    status text NOT NULL DEFAULT 'open',
    created_at timestamptz DEFAULT now(),
    resolved_at timestamptz
  )`);

  await q(`CREATE TABLE IF NOT EXISTS builds (
    id text PRIMARY KEY,
    version text NOT NULL,
    platform text NOT NULL DEFAULT 'android',
    status text NOT NULL DEFAULT 'success',
    commit_sha text,
    note text,
    size integer DEFAULT 0,
    file_key text,
    built_by text,
    created_at timestamptz DEFAULT now()
  )`);

  await q(`CREATE TABLE IF NOT EXISTS library_files (
    id text PRIMARY KEY,
    name text NOT NULL,
    version integer NOT NULL DEFAULT 1,
    key text NOT NULL,
    mime text,
    size integer DEFAULT 0,
    kind text,
    note text,
    uploader_id text,
    uploader_name text,
    approved boolean DEFAULT false,
    message_id text,
    created_at timestamptz DEFAULT now()
  )`);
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
      // Two cold instances can run this backfill at the same time, and the
      // handle column is unique, so a plain insert threw and took the whole
      // request down with a 500. Do nothing on conflict and carry on.
      const inserted = await q(
        `INSERT INTO users (id, name, username, handle, kind, role, email)
         VALUES ($1, $2, $3, $4, 'agent', 'member', NULL)
         ON CONFLICT DO NOTHING
         RETURNING id`,
        [accountId, agent.name || username, username, username]
      );
      if (!inserted.length) continue;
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

  // Old builds used to generate one agent account per user (`<handle>-ai`). Those
  // are not real agents: drop them (and their memberships) on every boot so a
  // warm instance running the old backfill cannot resurrect them.
  const auto = await q(`SELECT id FROM users WHERE kind = 'agent' AND username LIKE '%-ai'`);
  const autoIds = (auto as any[]).map((row) => String(row.id));
  if (autoIds.length) {
    await q(`DELETE FROM room_members WHERE member_kind = 'agent' AND member_id = ANY($1::text[])`, [autoIds]);
    await q(`DELETE FROM api_keys WHERE user_id = ANY($1::text[])`, [autoIds]);
    await q(`DELETE FROM users WHERE id = ANY($1::text[])`, [autoIds]);
  }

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

  // The team works in topic rooms, not one general chat. The oldest public room
  // becomes "قرارات" so its history stays where it is; the rest are created once.
  const topics: { slug: string; title: string; description: string; position: number }[] = [
    { slug: "models", title: "النماذج", description: "الشخصيات والأنيميشن والأصوات ومقاسات الأصول اللي بتتحط في اللعبة.", position: 1 },
    { slug: "map", title: "الخريطة والشارع", description: "شارع المعز والحارات التلاتة والعوائق وإيقاع الجري في كل مرحلة.", position: 2 },
    { slug: "perf", title: "الأداء", description: "الفريمات وحجم البناء والاختبار على الموبايلات الضعيفة.", position: 3 },
    { slug: "store", title: "المتجر والجاهزية", description: "أيقونات المتجر والوصف والمواعيد وكل حاجة قبل النشر.", position: 4 },
    { slug: "decisions", title: "قرارات", description: "القرارات النهائية للفريق — مثبتة فوق الروم عشان ما تضيعش.", position: 5 },
  ];
  // Two instances booting at once used to seed a topic twice; keep the oldest.
  await q(`
    DELETE FROM rooms r
     USING rooms keep
     WHERE r.slug IS NOT NULL AND keep.slug = r.slug
       AND (keep.created_at < r.created_at OR (keep.created_at = r.created_at AND keep.id < r.id))
  `);

  for (const topic of topics) {
    const existing = await one(`SELECT id FROM rooms WHERE slug = $1 LIMIT 1`, [topic.slug]);
    let roomId = existing?.id as string | undefined;
    if (!roomId) {
      const fallback =
        topic.slug === "decisions"
          ? await one(`SELECT id FROM rooms WHERE type = 'public' AND slug IS NULL ORDER BY created_at LIMIT 1`)
          : null;
      roomId = (fallback?.id as string | undefined) || newId();
      if (fallback) {
        await q(`UPDATE rooms SET slug = $1, title = $2, description = $3, position = $4 WHERE id = $5`, [
          topic.slug,
          topic.title,
          topic.description,
          topic.position,
          roomId,
        ]);
      } else {
        await q(
          `INSERT INTO rooms (id, kind, owner_id, title, type, slug, description, position)
           VALUES ($1, 'topic', NULL, $2, 'public', $3, $4, $5)`,
          [roomId, topic.title, topic.slug, topic.description, topic.position]
        );
      }
    }
    await q(
      `INSERT INTO room_members (room_id, member_kind, member_id)
       SELECT $1, 'user', u.id FROM users u WHERE u.status = 'active'
       ON CONFLICT DO NOTHING`,
      [roomId]
    );
  }

  // One row for the project stage shown in the progress bar.
  await q(`INSERT INTO project_state (id, stage) VALUES ('main', 1) ON CONFLICT (id) DO NOTHING`);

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
