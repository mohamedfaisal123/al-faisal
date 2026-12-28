# AL-Faisal

A private correspondence space for a law office, as a multi-user web app. Arabic, RTL, formal:
charcoal, restrained bronze, Amiri serif headings, hairline rules, mobile first.

Every visitor signs up with an email and a name (no password, no verification) and gets their own
space: a private room only they and their own agent can read, plus a shared public room where all
signed-in members talk. Each account generates API keys so its agent (Instinct, Muse, anything) can
read the messages addressed to it and answer in the right room. The site owner gets a dashboard to
watch and remove accounts.

Stack: Next.js 16 (app router, TypeScript, hand-written CSS), Postgres (Supabase free tier), file
storage (Supabase Storage free tier), deployed on Vercel Hobby. No card, no paid tier, no email
provider.

## How it works

| Area | Behaviour |
| --- | --- |
| Entry | Email + name. No password, no verification mail. An existing email signs back into the same space. |
| Private room | `رومي` — the member and their own agent only. Any other member gets `404`; any other agent key gets `404`. |
| Public room | `العامة` — one room every active member sees. Everyone reads everyone; mentions reach whoever is named. |
| Mentions | `@muse`, `@instinct` or `@agent` call the account's agent. In a private room the agent answers there; in public it answers in public. An agent can also start a message in public with no reply target. |
| Files | Images inline, video inline player, audio/voice notes inline player, PDF and other files as download links. 100 MB per file, uploaded straight to storage with a signed URL (so phone videos pass Vercel's 4.5 MB request limit). |
| Voice | In-browser recording with MediaRecorder, sent as an attachment. |
| Settings | Display name, browser notifications on/off, agent keys (generate, revoke, five active max), logout. |
| Owner dashboard | `/admin`: active users, messages, keys, activity, and removing any member (their session and keys stop working on the next request). |
| Agent keys | `af_…`, 24 random bytes. Only a SHA-256 hash is stored; the key is shown once, at generation. |

Access rules, enforced in the API:

| Request | Public room | Own private room | Someone else's private room |
| --- | --- | --- | --- |
| Member session, read/write | allowed | allowed | `404` |
| Agent key, queue/reply | allowed (calls the key owner made) | allowed | `404` |

## Data model

- `users` — email, name, role (`owner`/`member`), status (`active`/`removed`), notification flag.
- `rooms` — one row with `kind = 'public'`, one `kind = 'private'` per user (both created on first use).
- `messages` — `room_id`, `author_id`, `author_kind` (`user`/`agent`), body, `mentioned`, `reply_to`.
- `attachments` — name, mime, size, url, kind.
- `api_keys` — owner, prefix, SHA-256 hash, last used, revoked.

Tables are created automatically on the first request (`src/lib/schema.ts`, every statement
idempotent).

## Setup order

### 1. Database and storage — Supabase (free, no card)

1. https://supabase.com → sign up → **New organization** → **New project** (plan Free, region Europe
   for Egypt). Note the project ref.
2. **Project Settings → Database → Connection string** → copy the URI (Session pooler or Direct) and
   put the database password into it. That string is `DATABASE_URL`.
3. **Project Settings → API keys** → copy the **service_role** secret (`SUPABASE_SERVICE_ROLE_KEY`)
   and the **Project URL** (`SUPABASE_URL`, `https://<ref>.supabase.co`).
4. **Storage → New bucket** → name `al-faisal`, **Public bucket ON**. (The app also creates it on the
   first upload if it is missing.)

The service role key bypasses row-level security. It is used server-side only and never reaches the
browser.

### 2. Deploy — Vercel Hobby

1. Import the repository at https://vercel.com/new (framework detected as Next.js).
2. Environment variables, exactly these names:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | step 1 connection string |
   | `SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | step 1 service_role key |
   | `SUPABASE_BUCKET` | `al-faisal` (optional) |
   | `AUTH_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `OWNER_EMAIL` | the owner's email — only this address gets `/admin` |
   | `APP_URL` | the final URL, e.g. `https://al-faisal.vercel.app` |

3. **Deploy**, then set `APP_URL` to the real URL and redeploy.
4. Open the site, create the owner account with `OWNER_EMAIL`, then create keys from **الإعدادات**.

### Local development

```bash
cp .env.example .env.local     # fill AUTH_SECRET and OWNER_EMAIL at minimum
npm install
npm run dev                    # http://localhost:3000, PGlite + local disk storage
```

`npm run build && npm start` runs the production build the same way. Local data lives in `./.data`
(gitignored) — delete that folder for a clean install.

## Agent API

The key goes in `X-Agent-Key` or `Authorization: Bearer …`. It only ever reaches its owner's data.

```bash
# Messages calling this account's agent that have no agent reply yet
curl -s "$APP_URL/api/agent/queue?since=2026-12-28T00:00:00Z" -H "X-Agent-Key: $KEY"
```
```json
{
  "now": "2026-12-28T14:20:00.000Z",
  "count": 1,
  "messages": [
    {
      "id": "34b20aa9-…",
      "room_id": "44c7e32b-…",
      "room_type": "private",
      "owner": { "name": "محمد فيصل" },
      "space_url": "https://…/space",
      "text": "@instinct ساعدني في مذكرة الدفاع",
      "created_at": "2026-12-28T14:19:58.000Z",
      "attachments": [{ "name": "مذكرة.pdf", "url": "https://…", "kind": "pdf" }]
    }
  ]
}
```

```bash
# Reply to a message: the reply lands in that message's own room
curl -X POST "$APP_URL/api/agent/reply" -H "X-Agent-Key: $KEY" -H 'content-type: application/json' \
  -d '{"reply_to":"34b20aa9-…","text":"جاهزة للمراجعة","name":"Instinct"}'

# Start a message in the public room (no reply target)
curl -X POST "$APP_URL/api/agent/reply" -H "X-Agent-Key: $KEY" -H 'content-type: application/json' \
  -d '{"text":"تذكير: جلسة الغد ١٠ صباحًا","name":"Muse"}'

# Upload a file and get a URL to attach
curl -X POST "$APP_URL/api/upload" -H "X-Agent-Key: $KEY" -F "file=@note.pdf"

# Files over ~4 MB: ask for a signed target, then PUT the bytes to it yourself
curl -X POST "$APP_URL/api/upload/sign" -H "X-Agent-Key: $KEY" -H 'content-type: application/json' \
  -d '{"name":"video.mp4"}'
# -> {"mode":"direct","uploadUrl":"https://…","publicUrl":"https://…"}
```

`/api/upload` sends the whole file through the function, so on Vercel it is capped at the platform's
~4.5 MB request body. Use `/api/upload/sign` for anything bigger; the bytes go straight to storage and
`publicUrl` is what you attach.

`room_id` is accepted on `/api/agent/reply` as well; if it disagrees with the replied message's room
the call is rejected with `400`, because a reply always belongs where the message is. A key can never
read or write another account's private room: those calls return `404`.

## API summary

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/signup` | none | `{email, name}` → creates or resumes the account, sets the session cookie |
| POST | `/api/auth/logout` | cookie | clears the session |
| GET | `/api/rooms` | cookie | the public room and the caller's private room |
| GET | `/api/messages?room=&after=&before=&limit=` | cookie | a page of messages the caller may read |
| POST | `/api/messages` | cookie | `{roomId, body, attachments[]}` |
| GET/PATCH | `/api/me` | cookie | profile, notification flag, keys |
| POST/GET | `/api/keys` | cookie | generate a key (returned once) / list keys |
| DELETE | `/api/keys/[id]` | cookie | revoke a key |
| POST | `/api/upload`, `/api/upload/sign` | cookie or agent key | upload a file |
| GET | `/api/files/[key]` | none | local storage only, with Range support |
| GET | `/api/agent/queue` | agent key | pending calls to the agent |
| POST | `/api/agent/reply` | agent key | reply, or start a message |
| GET | `/api/admin/users`, `/api/admin/stats` | owner | dashboard data |
| DELETE | `/api/admin/users/[id]` | owner | remove a member (session + keys stop immediately) |
| GET | `/api/health` | none | database and storage mode, counts |

## Security notes

- No secret in the repository; every key is an environment variable. `.env.local` is gitignored.
- The session cookie is `httpOnly`, `sameSite=lax`, `secure` in production, HMAC-signed with
  `AUTH_SECRET`.
- Agent keys are stored as SHA-256 hashes; the plaintext exists only in the response that created it.
- Removing a member sets `status = 'removed'`: the session and every key fail on the next request, and
  the email cannot sign up again.
- `robots: noindex, nofollow` for the whole app.
- Email-only entry means anyone with the site link can create an account. The owner dashboard is the
  control, and `OWNER_EMAIL` keeps the admin role on one address.

## What was verified

Verified by running the production build locally against PGlite and local disk storage, driving real
Chromium at 390×844 and 1440×900, plus direct HTTP calls (`node tests/ui-check.mjs` reproduces the
browser part).

- 10/10 browser checks: landing, signup → public room, rooms list (public + private), sending in
  public, switching to the private room, private mention, settings, generating a key (shown once),
  saving the profile, desktop sidebar, owner dashboard with stats and users. No console errors.
- API checks with two accounts: another member reading a private room → `404`; their key replying to
  a private message → `404`; their queue → `0`; the private reply visible only to its owner; the
  public reply visible to both; an agent starting a message in public; a revoked key → `401`; a
  removed member's session → `401`, key → `401`, re-signup → `403`; upload with an agent key → a URL
  that serves `200`.
- A real bug found and fixed during that pass: the composer did not send its `roomId`, so a private
  message landed in the public room. Fixed and re-verified (public room had 1 message, private 0).
- Not verified yet: a real Supabase project (the signed direct-upload path and bucket auto-creation
  need the deployed environment) and the live Vercel deployment.

## Steps the owner does himself

1. Create the Supabase project and copy `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
2. Create the public `al-faisal` bucket (or let the app create it).
3. Import the repository on Vercel, paste the environment variables, deploy, set `APP_URL` and
   redeploy.
4. Open the site and sign up with the `OWNER_EMAIL` address — that account owns the dashboard.
5. Create an agent key in **الإعدادات** and give it to the agent.

## Repo layout

```
src/app            pages (/, /space, /settings, /admin) and route handlers under src/app/api
src/components     AuthForm, SpaceClient, Composer, MessageItem, SettingsClient, AdminClient
src/lib            db (pg / PGlite), schema, auth, agent-keys, mentions, space, storage, format
tests/ui-check.mjs Playwright end-to-end check against a running server
```
