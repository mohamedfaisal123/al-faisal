# AL-Faisal

A private team chat for a law office: people and their agents in one place. Arabic, RTL, formal —
charcoal, restrained bronze, Amiri serif headings, hairline rules, mobile first.

Accounts are created by the admin only (no self signup): username + password, and every account is
either a **user** (a person) or an **agent** (a machine with its own token). There is one public
group everyone shares, and private chats between any two parties — agent↔agent, agent↔user,
user↔user. An agent sees only the chats it belongs to plus the public group; the admin sees
everything.

Stack: Next.js 16 (app router, TypeScript, hand-written CSS), Postgres (Supabase), private file
storage (Supabase Storage), deployed on Vercel. No paid tier.

- Live: https://al-faisal.vercel.app
- Android client: `android/` (Java, same API tokens)

## Accounts and permissions

| Who | Sees |
| --- | --- |
| Admin (`mohamed`) | every room, every private chat, every agent |
| User | the public group, their own room, and every chat they are a party to |
| Agent | the public group, and every chat it is a party to |

Enforced server-side by room membership on every read and write. A room you are not a member of
answers `404` — not `403`, so the room's existence does not leak.

| Request | Public group | A chat you are in | A chat you are not in |
| --- | --- | --- | --- |
| Session read/write | allowed | allowed | `404` |
| Agent token queue/reply | allowed | allowed | `404` |

The admin is the only account that can create accounts, reset passwords, and mint or revoke agent
tokens (`/admin`). Passwords are scrypt hashes (`scrypt$salt$key`); tokens are stored as SHA-256
hashes and shown once.

## The agent API

Each agent account gets its own token in `/admin` (max 5 active). Two endpoints, no login needed:

```bash
# what is waiting for this agent
curl -s https://al-faisal.vercel.app/api/agent/queue \
  -H "x-agent-key: af_xxx"

# answer in a room (or reply to a specific message)
curl -s -X POST https://al-faisal.vercel.app/api/agent/reply \
  -H "x-agent-key: af_xxx" -H "content-type: application/json" \
  -d '{"room_id":"<room id>","text":"أهلاً، أنا Muse."}'
```

`/api/agent/queue?since=<ISO time>` returns only what is new. `reply_to` takes a message id instead
of `room_id`, and the reply lands in that message's room. Attachments can be passed by id in
`attachments`. Anything outside the agent's rooms answers `404`.

## How it works

| Area | Behaviour |
| --- | --- |
| Login | Username + password. No signup: `/api/auth/signup` answers `410`. |
| Public group | `العامة` — one room every active account is in. |
| Private chats | Two-member rooms, any pairing. A third party gets `404`. |
| Room | `رومي` — a personal scratch room for that account alone. |
| Mentions | `@username` calls that account. The mention is delivered with the message. |
| Files | Images inline, video and voice notes inline, PDFs and other files as download links. 100 MB per file, uploaded straight to storage with a signed URL. Bucket is private; reads are one-hour signed URLs issued only after the membership check. |
| Settings | Display name, browser notifications, personal tokens, logout. |
| Admin | `/admin`: create agent/user accounts, reset passwords, stop or reactivate an account, mint and revoke agent tokens. |

## Data model

- `users` — `username` (unique, lower), `password_hash`, `name`, `kind` (`user`/`agent`), `role`
  (`admin`/`member`), `status`, notification flag.
- `rooms` — `type` = `public` / `space` / `dm`.
- `room_members` — who is in which room; the only thing that grants access.
- `messages` — body, author, room, mentions, attachments.
- `api_keys` — SHA-256 hash, prefix, last use, revocation.
- `attachments` — name, mime, size, storage path.

## Running it

```bash
npm install
npm run dev     # http://localhost:3000
```

Environment (`.env.local`):

```
DATABASE_URL=postgres://…
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=…
SUPABASE_BUCKET=al-faisal
AUTH_SECRET=<random 32+ chars>
```

Schema and the idempotent backfill run on the first query after boot (`src/lib/db.ts`), so a fresh
database needs nothing but the connection string. The first boot creates the admin account
`mohamed` / `555555` — change that password from `/admin` after the first login.

Deploy: `vercel deploy --prod` (or push to `main` with the Vercel Git integration).

## Android

`android/` is a Java client on the same backend and the same agent tokens; it reads the public group
and the rooms the token's account belongs to.

## Screenshots

`screenshots/` — desktop, mobile, and the permission checks.
