# Private Nest Web

Web companion for Private Nest, built with Next.js App Router and HeroUI. Sprint 1
covers accounts, couple invites, and photo memories on top of the same Supabase
project used by the mobile app.

## Stack

- Next.js 16 (App Router, Turbopack) with React 19 and TypeScript strict.
- HeroUI v3 (`@heroui/react`, `@heroui/styles`) with Tailwind CSS v4.
- Supabase Auth, Postgres, and Storage through `@supabase/ssr`.
- TanStack Query for server state, React Hook Form with Zod for forms.
- Bun for install, scripts, and the lockfile.
- Vietnamese copy by default, kept in `src/lib/i18n.ts` with two-level keys.

## Requirements

- Bun 1.4 or newer.
- Node.js 20.9 or newer when a tool requires the Node runtime.
- A Supabase project that already has the Private Nest mobile schema and RPCs.

## Environment

The web app targets the Private Nest Supabase production project. Configure the
deployment or local shell with these names. Do not commit the values.

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_APP_URL=
NEXT_PUBLIC_ANALYTICS_ENDPOINT=
```

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are required.
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is accepted as the key alias. They must
  be the production project URL and its publishable/anon key. The web app has no
  placeholder project and no service-role key. If either value is missing, the
  app renders a configuration error, disables auth actions, and never creates a
  fake Supabase client.
- `NEXT_PUBLIC_APP_URL` is optional. It fixes the origin used in auth callback
  links when the app runs behind a proxy. Without it the browser origin is used.
- `NEXT_PUBLIC_ANALYTICS_ENDPOINT` is optional. When set, events are also posted
  there with `keepalive`. Without it, events go to `window.dataLayer`.

`NEXT_PUBLIC_*` values are compiled into the production build. Build and deploy
the internal preview with the production values present. The build itself stays
green without them so CI can run, but such a build is not a usable preview.

## Scripts

```sh
bun install
bun run dev
bun run quality
bun run build
bun run start
```

- `bun run quality` runs Biome and `tsc --noEmit`.
- `bun run build` produces the production build. It stays green without live
  Supabase values, but a usable preview must be built with the production values.
- Internal preview: `bun run build && bun run start` behind the team network.

## Routes

| Route                                 | Access    | Purpose                                                     |
| ------------------------------------- | --------- | ----------------------------------------------------------- |
| `/`                                   | Public    | Landing page with sign-in and registration entry points.    |
| `/login`, `/register`                 | Public    | Email/password and OAuth entry. `next` is preserved.        |
| `/forgot-password`, `/reset-password` | Public    | Password recovery through Supabase email links.             |
| `/auth/callback`                      | Public    | Exchanges the PKCE code and returns to `next`.              |
| `/invite/[token]`                     | Public    | Preview, confirmation, terminal states, and acceptance.     |
| `/home`                               | Signed in | Partner, invite, counters, and recent memories.             |
| `/memories`                           | Signed in | List with all, mine, and partner filters.                   |
| `/memories/new`                       | Signed in | One static photo per save, with single-file drop and retry. |
| `/memories/[id]`                      | Signed in | Detail, video/poster rendering, edit, and delete.           |
| `/account`                            | Signed in | Display name, password, invite, sign out, preview notes.    |

Signed-in routes are guarded on the server with `supabase.auth.getClaims()`.
The Proxy refreshes the session cookie before rendering.

## Reused mobile contracts

The web app reads the existing mobile schema and does not change it.

- Invites: `get_or_create_crush_invite_token_v2`, `preview_crush_invite`, and
  `accept_crush_invite`. The token is 48 hex characters and lives 14 days.
- Couple: `crush_relationships` with `kind = 'pair'`, plus the existing
  `user_profiles` partner select policy.
- Memories: the `memories` table with `photo_uri`, `video_uri`, `poster_uri`,
  `memory_date`, and creator snapshot columns. The existing RLS policies decide
  whether the viewer is the owner, the couple partner, or a connected family
  member.
- Storage: the private `memories-photos` bucket, signed URLs with a 3600 second
  TTL. Avatars use the public `profile-avatars` bucket.
- Mobile deep link: `homemind://crush/join?token=<token>`. The invite card offers
  both the web link and this app link, so a web-created invite opens on mobile.

One memory row stores exactly one static photo in `photo_uri`. Each save selects
one file, uploads it to a path derived from the memory UUID, and inserts one row.
Selecting another photo after a save starts a new memory with a new UUID. There
is no schema migration and no mobile change for this rule.

## Invite and auth continuity

- `next=/invite/<token>` is carried through email login, registration email
  confirmation, password recovery, and OAuth redirect URLs.
- The token is also remembered in `sessionStorage` for the current tab.
- `/auth/callback` validates `next` as an internal path before redirecting.
- Acceptance is idempotent on the server. The confirm button is disabled while a
  request is in flight, and a repeat call returns the same relationship.
- Terminal invite states are shown separately: invalid, expired, used, self
  invite, already partnered, and conflict.

## Single-photo save behavior

- One static photo per save. The file input accepts one file; a desktop drop that
  contains several files uses the first one and shows a notice.
- A client-generated memory UUID is created when the photo is selected and stays
  the same through every upload and row-save retry.
- The Storage path is `${userId}/${memoryId}.${ext}`. Retrying an upload uses the
  same path with `upsert: true`, so an ambiguous successful upload is safe to
  repeat without creating a second object.
- The row is inserted only after the upload succeeds. A failed insert keeps the
  uploaded path and retries the insert without uploading again.
- If the insert response is lost, the retry uses the same UUID. A duplicate key
  path fetches the existing row and succeeds only when that row references the
  same `photo_uri`; a different photo is treated as a conflict.
- Success is shown only after the persisted row's `photo_uri` matches the
  uploaded path. The UI reports uploading, uploaded, saving, saved, and error
  states separately.
- `memory_created` fires once per saved memory. `first_memory_saved` fires once
  per user/browser, guarded by a local marker, so retries do not double count.

## Analytics

`src/lib/analytics.ts` keeps a typed event map and an allowlist per event. The
events are: invite opened, invite preview viewed, invite created, invite shared,
invite accept started, invite accepted, invite failed, couple connected, login
completed, signup completed, memory created, memory updated, memory deleted, and
first memory saved.

Invite tokens, email addresses, memory text, and private image URLs are never
part of the payload. Events are pushed to `window.dataLayer` and optionally to
`NEXT_PUBLIC_ANALYTICS_ENDPOINT`.

## Security notes

- No service-role key is used in the web app. All reads and writes use the signed
  in user's JWT and existing RLS policies.
- There is no placeholder Supabase project. Missing configuration is a visible
  error, not a fake client.
- Signed media URLs are created only when the user still has Storage SELECT
  permission. Already issued URLs expire within 3600 seconds after a disconnect.
- Protected routes are checked on the server, not only by hiding UI.
- Error copy is mapped through `src/lib/errors.ts`; raw Supabase messages and
  tokens are not rendered.

## Production configuration status

The production client configuration was loaded from the mobile app's two public
client assignments into an ignored `.env.local` with mode `0600`. The URL and key
are present; neither value is recorded here. No other mobile variable was read.

Verified against the production project on 2026-12-03:

- Auth health endpoint returns `200`.
- Auth settings report Google, Apple, Facebook, and email providers enabled.
- `mailer_autoconfirm` is `true` and `disable_signup` is `false`.
- Anonymous reads of `memories`, `crush_relationships`, and `user_profiles`
  return `0` rows.
- An anonymous Storage signed-URL request for `memories-photos` returns `400`.
- Anonymous `preview_crush_invite` with an invalid 48-character token returns
  `status: invalid` and `can_show_identity: false`.
- A login attempt with an invalid `.invalid` email returns the mapped
  "Email hoặc mật khẩu chưa đúng" message, not a raw Supabase error.

Still unverified or unavailable:

- Supabase Auth URL Configuration must include the web origin and
  `<web-origin>/auth/callback` for Google, Apple, and Facebook. The provider
  flags are enabled, but a completed OAuth round trip was NOT_RUN without
  dedicated accounts and confirmed redirect settings.
- Apple web sign-in needs a configured Services ID and key. The mobile script
  defaults to the `app.homemind.auth` Services ID; the web project must confirm
  its own.
- Because `mailer_autoconfirm` is `true`, the registration email-confirmation
  state cannot be exercised on this project. The code supports it.
- Dedicated test accounts A, B, and C are not available in this worktree, so
  authenticated invite, profile, partner, and memory-write probes are NOT_RUN.
- The couple-share `memories` SELECT policy is defined in
  `sql/supabase-memories-crush-share.sql` in the mobile repo, not in a migration.
  Confirm it exists on the production project.
- Android emulator verification is NOT_RUN: "Android emulator video needs working
  ffmpeg with the libx264 encoder. Install it on the device host's PATH or set
  SERVE_EMU_FFMPEG there, then retry opening the emulator."

## Sprint 1 acceptance status

| AC   | Implementation                                                       | Evidence                                                                     |
| ---- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| AC-1 | Landing, auth, invite, memories, and both web/mobile invite links.   | Partial: landing and invalid-invite render on desktop and iOS Safari.        |
| AC-2 | Shared project, profile bootstrap, partner query, RLS-backed data.   | Partial: production auth health, providers, invalid-credential mapping.      |
| AC-3 | `next` continuity, callback, idempotent accept, terminal states.     | Partial: invalid invite terminal state on desktop and iOS.                   |
| AC-4 | Server guard, RLS-only access, 3600 second signed URL TTL.           | Partial: anon reads 0 rows, anon signing 400, logged-out redirect.           |
| AC-5 | One photo, stable UUID, upload upsert, idempotent insert, row check. | Implementation complete; live upload/retry NOT_RUN without test accounts.    |
| AC-6 | Quality, production build, and browser/device checks.                | Partial: quality/build/precheck and desktop/iOS smoke pass; Android NOT_RUN. |

The full primary scenario, successful mobile-account login, invite acceptance,
OAuth completion, and memory writes remain for verification with dedicated test
accounts. No real user data or production schema change was used.

## Verification evidence

Run in this worktree on 2026-12-03:

- `bun install --frozen-lockfile` → exit 0.
- `bun run quality` → exit 0 (Biome 85 files, 0 diagnostics; `tsc --noEmit` 0
  errors).
- `bun run build` with the production `.env.local` → exit 0 (Next.js 16.5.0,
  all app routes dynamic).
- `PRECHECK_FULL=1 ~/.agent-tools/precheck Private-Nest origin/develop
  ~/.agent-tools/orchestrator/runs/PN-1203-3/cut.md` at HEAD → exit 0.

The precheck line reports `banned 0`, `comments 0 added`, `identity ok`,
`paths ok`, and `AC 6 (probe 4)`. The 18 `export_default` warnings are the
Next.js page, layout, and config files the framework requires.

Desktop Chromium preview: landing, login, and invalid-invite pages rendered with
no console errors; the login form and Google/Apple/Facebook buttons were enabled;
a 430x932 viewport had no horizontal overflow. iOS Safari on iPhone 18 Pro – T3
(iOS 27.2) rendered the landing, login, and invalid-invite pages with the same
copy and enabled controls.

## Out of scope

Video creation, Live Photo capture, dates, shared fund, notes, Vault, AI, and
Nest Plus purchases are later cuts. This sprint ships static photo creation and
displays existing mobile video or Live Photo rows through their poster and video
fields.
