// Full database schema. Every statement is idempotent, so it can run on boot
// against a fresh Supabase project or the local Postgres.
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
  `CREATE TABLE IF NOT EXISTS rooms (
    id text PRIMARY KEY,
    kind text NOT NULL DEFAULT 'private',
    owner_id text REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS rooms_public_once ON rooms (kind) WHERE kind = 'public'`,
  `CREATE UNIQUE INDEX IF NOT EXISTS rooms_private_per_user ON rooms (owner_id) WHERE kind = 'private'`,
  `CREATE TABLE IF NOT EXISTS messages (
    seq bigserial PRIMARY KEY,
    id text UNIQUE NOT NULL,
    room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    author_id text REFERENCES users(id) ON DELETE SET NULL,
    author_kind text NOT NULL DEFAULT 'user',
    author_name text NOT NULL,
    body text NOT NULL DEFAULT '',
    reply_to text,
    mentioned text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS messages_room_seq ON messages (room_id, seq)`,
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
];
