// The whole database schema. Every statement is idempotent, so the app can run
// it on boot against a fresh Supabase project or the local Postgres.
export const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS rooms (
    id text PRIMARY KEY,
    slug text UNIQUE NOT NULL,
    title text NOT NULL,
    created_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS members (
    id text PRIMARY KEY,
    room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    email text NOT NULL,
    name text NOT NULL,
    role text NOT NULL DEFAULT 'member',
    joined_at timestamptz NOT NULL DEFAULT now(),
    removed_at timestamptz,
    UNIQUE (room_id, email)
  )`,
  `CREATE TABLE IF NOT EXISTS messages (
    seq bigserial PRIMARY KEY,
    id text UNIQUE NOT NULL,
    room_id text NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    author_email text NOT NULL,
    author_name text NOT NULL,
    author_kind text NOT NULL DEFAULT 'user',
    body text NOT NULL DEFAULT '',
    reply_to text,
    mentioned text[] NOT NULL DEFAULT '{}',
    instinct_status text,
    instinct_error text,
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
