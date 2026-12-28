# AL-Faisal — غرفة المراسلات

A private correspondence room for a law office. Arabic, RTL, formal: deep charcoal, restrained
bronze, serif headings, thin rules, mobile first.

**خلاصة بالعربي:** التطبيق جاهز. لكي يعمل على الإنترنت تحتاج ثلاث خطوات فقط: مشروع Supabase مجاني
(قاعدة بيانات + تخزين ملفات)، حساب Resend مجاني (لإشعار @instinct بالبريد)، ثم استيراد المستودع على
Vercel وإضافة المتغيّرات. كل الخطوات بالترتيب في قسم **Setup order** أدناه. لا يحتاج أي منها بطاقة
بنكية.

---

## What it does

| Area | Behaviour |
| --- | --- |
| Entry | Email only. No password, no verification email, no magic link. Optional display name. |
| Rooms | Each room has a 24-character random slug (`/room/GNCm3yqvapibvoXUHUZJ8vgw`). Nothing is listed publicly; the link is the only way in. |
| Membership | Opening a room link while signed in joins it automatically. The room creator is the owner. The owner can remove any member; a removed member's next request is refused. |
| Messages | Text with author and timestamp, day dividers, infinite scroll (30 per page, older pages load on scroll). New messages arrive by 3-5s polling. |
| Mentions | `@instinct`, `@muse`, and every member (by email handle such as `@owner`, or by display name such as `@محمد فيصل`). Mentions are highlighted; autocomplete appears as you type `@`. Browser notifications fire for mentions and agent replies when the tab is hidden. |
| Files | Images inline, video inline player, audio and voice notes inline player, PDF and other files as download links. 100 MB per file. |
| Voice | In-browser recording with MediaRecorder (webm/opus, mp4 on Safari), sent as a normal attachment. |
| Muse bridge | `GET /api/queue`, `POST /api/reply`, `POST /api/upload`, all with `X-Muse-Key`. |
| Instinct bridge | A message mentioning `@instinct` sends an email (Resend) with the text, attachment links and room link. Instinct replies with `POST /api/reply` and `X-Instinct-Key`. |

Stack: Next.js 16 (app router, TypeScript, no UI framework), Postgres (Supabase free tier), Supabase
Storage (free tier), Resend (free tier), deployed on Vercel Hobby. All free, no card.

## How it stores data

- **Production:** `DATABASE_URL` → Supabase Postgres. Tables are created automatically on the first
  request (`src/lib/schema.ts`, all statements idempotent).
- **Production files:** Supabase Storage. The browser asks `/api/upload/sign` for a signed URL and
  uploads **straight to storage**, so a 40 MB phone video never touches the serverless body limit
  (Vercel Hobby caps a request body at 4.5 MB). The bucket is created automatically on first upload
  and is public-read, because attachment URLs must open directly in the browser.
- **Local development:** with `DATABASE_URL` empty the app uses PGlite (Postgres compiled to
  WebAssembly) at `./.data/pg`, and stores uploads on disk under `./.data/uploads`, served by
  `/api/files/[key]` with HTTP Range support. No account needed to run it locally.

## Setup order

Do these in order. Every step is free.

### 1. Database — Supabase (no card)

1. Go to https://supabase.com → **Start your project** → sign in with GitHub or email.
2. **New project**: name `al-faisal`, choose a region close to Egypt (`eu-central-1` works), set a
   database password, plan **Free**.
3. Wait for provisioning (~2 min), then **Project Settings → Database → Connection string → URI**.
   Copy the **Session pooler** string (port 6543) or the **Direct connection** string (port 5432), and
   replace `[YOUR-PASSWORD]` with the password you set. Append `?sslmode=require` if it is missing.
   That whole string is `DATABASE_URL`.
4. Tables: nothing to do. The app creates them on the first request. (If you prefer to see them, run
   the statements in `src/lib/schema.ts` in the Supabase **SQL Editor**.)

### 2. File storage — Supabase Storage (same project)

1. **Project Settings → API**: copy **Project URL** → `SUPABASE_URL`, and the **service_role** secret
   key → `SUPABASE_SERVICE_ROLE_KEY`.
2. Bucket: nothing to do. The app creates the public bucket named by `SUPABASE_BUCKET` (default
   `al-faisal`) on the first upload. If your project forbids that, create it by hand: **Storage → New
   bucket → name `al-faisal` → Public bucket ON**.

The service role key bypasses row-level security. It is only ever used server-side, never sent to the
browser.

### 3. Email — Resend (no card)

1. Go to https://resend.com → sign up (free tier: 3,000 emails/month, 100/day).
2. **API Keys → Create API Key** (sending access) → `RESEND_API_KEY`.
3. Free accounts can only send **to the address the account was created with** until you verify a
   domain. So set `INSTINCT_EMAIL` to that same address, and keep `MAIL_FROM` as
   `AL-Faisal <onboarding@resend.dev>`. Once you verify a domain in Resend, set `MAIL_FROM` to an
   address on it and `INSTINCT_EMAIL` to any inbox you read.

### 4. Generate the three secrets

```bash
node -e "console.log('AUTH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('MUSE_KEY=' + require('crypto').randomBytes(24).toString('base64url'))"
node -e "console.log('INSTINCT_KEY=' + require('crypto').randomBytes(24).toString('base64url'))"
```

### 5. Deploy — Vercel Hobby

1. https://vercel.com → **Add New → Project** → import the GitHub repository → framework is detected
   as Next.js, leave the build settings alone.
2. **Environment Variables** (Production, Preview and Development), exactly these names:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | step 1 connection string |
   | `SUPABASE_URL` | step 2 project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | step 2 service_role key |
   | `SUPABASE_BUCKET` | `al-faisal` (optional) |
   | `AUTH_SECRET` | step 4 |
   | `MUSE_KEY` | step 4 |
   | `INSTINCT_KEY` | step 4 |
   | `INSTINCT_EMAIL` | the Resend account's own address |
   | `RESEND_API_KEY` | step 3 |
   | `MAIL_FROM` | `AL-Faisal <onboarding@resend.dev>` |
   | `APP_URL` | your final URL, e.g. `https://al-faisal.vercel.app` (no trailing slash) |

3. **Deploy**. Then set `APP_URL` to the real deployment URL if it differs, and **Redeploy** so room
   links in emails point at the right host.
4. Open the URL, enter your email, press **غرفة جديدة**, name the room (the default title is
   `AL-Faisal`), and share the `/room/...` link. Nothing else is needed.

### Local development

```bash
cp .env.example .env.local     # fill AUTH_SECRET, MUSE_KEY, INSTINCT_KEY at minimum
npm install
npm run dev                    # http://localhost:3000, uses PGlite + local disk
```

`npm run build && npm start` runs the production build the same way.

## Bridge APIs

All bridge calls are authenticated by header, never by cookie, and the keys are compared in constant
time. Keys live only in environment variables.

### Muse

```bash
# Messages that mention @muse and have no Muse reply yet
curl -s "$APP_URL/api/queue?since=2026-12-28T00:00:00Z" -H "X-Muse-Key: $MUSE_KEY"
```
```json
{
  "now": "2026-12-28T13:33:00.000Z",
  "count": 1,
  "messages": [
    {
      "id": "19346c28-b5e7-435e-bb0a-575c264c18eb",
      "room": { "slug": "GNCm3yq...", "title": "AL-Faisal" },
      "room_url": "https://.../room/GNCm3yq...",
      "author": { "email": "owner@example.com", "name": "محمد فيصل", "kind": "user" },
      "text": "تحية طيبة، أرفق لكم محضر الاجتماع. @muse راجع المرفقات.",
      "created_at": "2026-12-28T13:33:01.000Z",
      "attachments": [{ "name": "meeting-720p.mp4", "url": "https://.../meeting-720p.mp4", "kind": "video" }]
    }
  ]
}
```

```bash
# Reply inside the room, authored as Muse
curl -X POST "$APP_URL/api/reply" -H "X-Muse-Key: $MUSE_KEY" -H 'content-type: application/json' \
  -d '{"reply_to":"19346c28-...","text":"تمت المراجعة.","attachments":[{"name":"note.pdf","url":"https://..."}]}'

# Upload a file and get a URL
curl -X POST "$APP_URL/api/upload" -H "X-Muse-Key: $MUSE_KEY" -F "file=@note.pdf"
```

Once a Muse reply exists for a message, `/api/queue` stops returning it. A message is re-queued only
if it is mentioned again in a new message.

### Instinct

A message containing `@instinct` sends this email to `INSTINCT_EMAIL`:

- subject: `[AL-Faisal] @instinct · <room title> · <author name>`
- body: the message text, the attachment names with absolute URLs, the room link, the message id, and
  the exact reply call. `Reply-To` is the author's email.
- delivery status is stored on the message and shown under it (`أُرسل إشعار إلى Instinct بالبريد`,
  or a warning when the send failed).

Instinct replies with the same endpoint and its own key:

```bash
curl -X POST "$APP_URL/api/reply" -H "X-Instinct-Key: $INSTINCT_KEY" -H 'content-type: application/json' \
  -d '{"reply_to":"<message id>","text":"تم تسجيل الملخص."}'
```

## API summary

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | none | `{email, name}` → sets the signed session cookie |
| POST | `/api/auth/logout` | cookie | clears the session |
| GET | `/api/rooms` | cookie | rooms you belong to |
| POST | `/api/rooms` | cookie | `{title}` → creates a room and its random slug |
| GET | `/api/rooms/[slug]` | cookie | room, your role, members; joins you if new |
| DELETE | `/api/rooms/[slug]/members/[id]` | owner | removes a member |
| GET | `/api/messages?slug=&after=&before=&limit=` | cookie | newest page, older page, or everything after a cursor |
| POST | `/api/messages` | cookie | `{slug, body, attachments[]}` |
| POST | `/api/upload/sign` | cookie or bridge key | signed direct upload target, or `{mode:"proxy"}` locally |
| POST | `/api/upload` | cookie or bridge key | multipart upload → `{url}` |
| GET | `/api/files/[key]` | none | local storage only, with Range support |
| GET | `/api/queue?since=` | `X-Muse-Key` | Muse queue |
| POST | `/api/reply` | `X-Muse-Key` / `X-Instinct-Key` | reply authored as Muse or Instinct |
| GET | `/api/health` | none | database mode, storage mode, mail config, counts |

## Security notes

- No secret is in the repository; every key is an environment variable (`.env.example` lists the names
  only). `.env.local` is gitignored.
- The session cookie is `httpOnly`, `sameSite=lax`, `secure` in production, and signed with
  `AUTH_SECRET` (HMAC-SHA256, constant-time compare).
- Room slugs are 24 characters from a 56-character alphabet (~139 bits).
- Bridge keys are compared with `crypto.timingSafeEqual`; a wrong key gets 401.
- `robots: noindex, nofollow` is set for the whole app.
- Email-only entry means anyone holding a room link can join with any address. That is the requested
  trade-off; removal by the owner is the control.

## What was verified, and how

Verified by running the production build locally (`npm run build && npm start`) against PGlite and
local disk storage, driving a real Chromium browser (Playwright, mobile 390×844 and desktop
1440×900) plus direct HTTP calls. `node tests/ui-check.mjs` reproduces the browser part.

- 28/28 browser checks pass: login, deep-link → login → room, message rendering, inline image,
  inline video with real metadata (`1280×720`, 30 s), PDF download link, mention highlighting,
  mention autocomplete, message send, voice recording and playback, image upload from the device,
  polling pickup in under 5 s, members drawer, unknown-slug screen, infinite scroll (30 → 45),
  desktop members column, a **6.5 MB video uploaded from the browser**, and the removed-member screen.
- Server side: 6.8 MB video uploaded, byte-identical after download (sha256), `Range` request returns
  `206` with the right `Content-Range`, Muse queue before/after reply (1 → 0), wrong key → 401,
  Instinct reply authored correctly, owner removal → the removed member's next request is 403.
- Email: the Resend call was captured by a local stub; the captured request has the right recipient,
  sender, Arabic subject, body text with room link and message id, and `Reply-To` set to the author.
  **A real Resend send was not performed** — that needs the owner's API key.
- Not verified here: a real Supabase project (the signed direct-upload path and the bucket
  auto-creation are code-complete but need the owner's project), and real Vercel deployment. Browser
  notification *delivery* could not be observed because headless Chromium denies the notification
  permission; the permission button and the code path are in place.

## Steps the owner does himself

1. Create the Supabase project and copy `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.
2. Create the Resend account, copy `RESEND_API_KEY`, and note which email the account belongs to
   (that address becomes `INSTINCT_EMAIL` until a domain is verified).
3. Generate `AUTH_SECRET`, `MUSE_KEY`, `INSTINCT_KEY`.
4. Import the repository on Vercel, paste the environment variables, deploy, then set `APP_URL` to the
   deployment URL and redeploy.
5. Open the app, press **غرفة جديدة**, name the room, and share the room link.

## Repo layout

```
src/app            pages (/, /new, /room/[slug]) and route handlers under src/app/api
src/components     LoginForm, NewRoomForm, RoomClient, Composer, MessageItem, MembersPanel
src/lib            db (pg / PGlite), schema, auth, mentions, storage, mail, rooms, format
tests/ui-check.mjs Playwright end-to-end check against a running server
```

## Getting the code into GitHub

The handover includes a git bundle (full history) and a source zip. Either works:

**A. From the bundle**

```bash
git clone al-faisal.bundle al-faisal
cd al-faisal
git remote set-url origin https://github.com/<your-account>/al-faisal.git
git push -u origin main
```

**B. From the zip**

```bash
unzip al-faisal-source.zip -d al-faisal
cd al-faisal
git init && git add -A && git commit -m "AL-Faisal"
git remote add origin https://github.com/<your-account>/al-faisal.git
git push -u origin main
```

Create the repository on GitHub first (private is fine), empty, without a README. Then import it on
Vercel as in step 5.
