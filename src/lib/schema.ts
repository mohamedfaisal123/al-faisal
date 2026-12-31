// Full database schema. Every statement is idempotent, so it can run on boot
// against a fresh Supabase project or the local Postgres.
//
// Model (v2):
//   rooms.type   public | space | dm | agent_dm
//   room_members (room_id, member_kind user|agent, member_id) — the only source of access
//   agents       one per user, addressed by a unique handle (@handle)
//   users.handle unique handle so people can be mentioned too
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    email text UNIQUE NOT NULL,
    name text NOT NULL,
    role text NOT NULL DEFAULT 'member',
    status text NOT NULL DEFAULT 'active',
    notif boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    removed_at timestamptz
  )`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS handle text`,
  `ALTER TABLE users ALTER COLUMN email DROP NOT NULL`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS username text`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'user'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users (lower(username)) WHERE username IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_handle_unique ON users (lower(handle)) WHERE handle IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS api_keys (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL DEFAULT 'Agent key',
    prefix text NOT NULL,
    hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    revoked_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS api_keys_hash ON api_keys (hash)`,
  `CREATE TABLE IF NOT EXISTS agents (
    id text PRIMARY KEY,
    owner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL,
    handle text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agents_owner_once ON agents (owner_id)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS agents_handle_unique ON agents (lower(handle))`,
  `CREATE TABLE IF NOT EXISTS rooms (
    id text PRIMARY KEY,
    kind text NOT NULL DEFAULT 'private',
    owner_id text REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE rooms ADD COLUMN IF NOT EXISTS type text`,
  `CREATE UNIQUE INDEX IF NOT EXISTS rooms_public_once ON rooms (kind) WHERE kind = 'public'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS rooms_private_per_user ON rooms (owner_id) WHERE kind = 'private'`,
  `CREATE TABLE IF NOT EXISTS room_members (
    room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    member_kind text NOT NULL,
    member_id text NOT NULL,
    added_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, member_kind, member_id)
  )`,
  `CREATE INDEX IF NOT EXISTS room_members_member ON room_members (member_kind, member_id)`,
  `CREATE TABLE IF NOT EXISTS messages (
    seq bigserial PRIMARY KEY,
    id text UNIQUE NOT NULL,
    room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    author_id text,
    author_kind text NOT NULL DEFAULT 'user',
    author_name text NOT NULL,
    body text NOT NULL DEFAULT '',
    reply_to text,
    mentioned text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS messages_room_seq ON messages (room_id, seq)`,
  // author_id points at a user OR an agent id; the old single-model foreign key
  // would reject an agent author.
  `ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_author_id_fkey`,
  `CREATE INDEX IF NOT EXISTS messages_reply_to ON messages (reply_to)`,
  `CREATE TABLE IF NOT EXISTS attachments (
    id text PRIMARY KEY,
    message_id text NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    name text NOT NULL,
    mime text NOT NULL,
    size integer NOT NULL DEFAULT 0,
    url text NOT NULL,
    kind text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS attachments_message ON attachments (message_id)`,
  // Topic rooms for the team: a one-line description, a fixed order, and pins.
  `ALTER TABLE rooms ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT ''`,
  `ALTER TABLE rooms ADD COLUMN IF NOT EXISTS slug text`,
  `ALTER TABLE rooms ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0`,
  `ALTER TABLE room_members ADD COLUMN IF NOT EXISTS last_read_seq bigint NOT NULL DEFAULT 0`,
  `CREATE UNIQUE INDEX IF NOT EXISTS rooms_slug_once ON rooms (slug) WHERE slug IS NOT NULL`,
  `ALTER TABLE tasks ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'team'`,
  `ALTER TABLE decisions ALTER COLUMN decided_at DROP NOT NULL`,
  `ALTER TABLE decisions ALTER COLUMN decided_at DROP DEFAULT`,
  `CREATE TABLE IF NOT EXISTS decisions (
    id text PRIMARY KEY,
    title text NOT NULL,
    reason text NOT NULL DEFAULT '',
    decided_by text NOT NULL DEFAULT '',
    decided_at timestamptz NOT NULL DEFAULT now(),
    message_id text,
    room_id text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id text PRIMARY KEY,
    code text NOT NULL,
    title text NOT NULL,
    owner text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'open',
    branch text NOT NULL DEFAULT '',
    note text NOT NULL DEFAULT '',
    position integer NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS project_state (
    id text PRIMARY KEY,
    stage integer NOT NULL DEFAULT 1,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS room_pins (
    room_id text NOT NULL,
    message_id text NOT NULL,
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (room_id, message_id)
  )`,
];
