# Private Nest Web

Web companion for Private Nest, built with Next.js App Router and HeroUI. Sprint 1
covers accounts, couple invites, and photo memories on top of the same production
Supabase project used by the mobile app.

The main scenario starts on web: A shares a web HTTPS invite, B accepts it on web
and saves a photo, A sees that memory on mobile, then B uses the same account on
mobile to edit the memory B created on web and A or B reloads web to see the
update. Editing remains owner-only under the existing mobile/RLS contract, so
both partners view shared memories and each creates their own; only the record
owner edits or deletes. The mobile-to-web share flow is out of Sprint 1; no
mobile change is required. A web-created invite also stays usable in the
installed mobile app through the existing `homemind://` link.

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
- The Private Nest production Supabase project with the existing mobile schema,
  RPCs, Storage buckets, and RLS policies.

## Environment

The web app targets the Private Nest Supabase production project. Configure the
deployment or local shell with these names. Do not commit the values.

```text
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
NEXT_PUBLIC_APP_URL=
NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN=
NEXT_PUBLIC_ANALYTICS_ENDPOINT=
```

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are required.
  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is accepted as the key alias. The app
  has no placeholder project, no service-role key, and no production bypass. If
  either value is missing, it renders a configuration error, disables auth
  actions, and never creates a fake Supabase client.
- `NEXT_PUBLIC_APP_URL` sets the single canonical origin used across SEO
  canonicals, Open Graph / Twitter share URLs, `robots.txt`, `sitemap.xml`,
  JSON-LD, `apple-itunes-app`, auth callback links, invite links, and
  continuation checks. The planned public production origin is
  `https://private-nest.vercel.app`. Without it, the browser origin is used on
  the client and `http://localhost:3000` on the server.
- `NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN` is optional. When set, App Store
  download links append `pt=<token>` alongside `ct` and `mt=8`.
- `NEXT_PUBLIC_ANALYTICS_ENDPOINT` is optional. When set, events are posted with
  `keepalive`, `referrerPolicy: no-referrer`, and no credentials.

`NEXT_PUBLIC_*` values are compiled into the production build. Build and deploy
the internal preview with the production values present. The build stays green
without them for CI, but such a build is not a usable preview.

## Scripts

```sh
bun install
bun run dev
bun run quality
bun run build
bun run start
```

- `bun run quality` runs Biome and `tsc --noEmit`.
- `bun run build` produces the production build.
- Internal preview: `bun run build && bun run start` behind the team network.

The CI workflow pins `oven-sh/setup-bun` to the verified v2 commit
`0c5077e51419868618aeaa5fe8019c62421857d6` and declares
`permissions: contents: read`.

## Routes

| Route                                                                        | Access    | Purpose                                                                      |
| ---------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------- |
| `/`                                                                          | Public    | Vietnamese landing page, app download links/QR, FAQ, and session-aware CTAs. |
| `/privacy`, `/terms`, `/support`                                             | Public    | Legal and support pages with per-page canonicals and store/FAQ/email links.  |
| `/opengraph-image`, `/twitter-image`                                         | Public    | 1200×630 PNG Private Nest share cards rendered via `next/og`.                |
| `/manifest.webmanifest`, `/robots.txt`, `/sitemap.xml`                       | Public    | PWA manifest, crawler rules, and sitemap of the four public canonicals.      |
| `/{vi,en}`, `/{vi,en}/{privacy,terms,support,opengraph-image,twitter-image}` | Public    | Single-hop 308 permanent redirects to unprefixed paths preserving queries.   |
| `/login`, `/register`                                                        | Public    | Email/password and OAuth entry. `next` is preserved.                         |
| `/forgot-password`, `/reset-password`                                        | Public    | Password recovery through Supabase email links.                              |
| `/auth/callback`                                                             | Public    | Verifies PKCE code or email token hash, then returns.                        |
| `/auth/oauth/ack`                                                            | Public    | Clears the short OAuth completion cookie after client tracking.              |
| `/auth/recovery/clear`, `/auth/recovery/reset`                               | Public    | Recovery cookie clear and server-verified password update endpoints.         |
| `/invite/[token]`                                                            | Public    | Preview, confirmation, role recovery, terminal states.                       |
| `/home`                                                                      | Signed in | Partner, invite, counters, and recent memories.                              |
| `/memories`                                                                  | Signed in | List with all, mine, and partner filters.                                    |
| `/memories/new`                                                              | Signed in | One static photo per save, single-file drop and retry.                       |
| `/memories/[id]`                                                             | Signed in | Detail, video/poster rendering, edit, and delete.                            |
| `/account`                                                                   | Signed in | Display name, password, invite, sign out, preview notes.                     |

Signed-in routes are guarded on the server with `supabase.auth.getClaims()`.
The Proxy refreshes the session cookie before rendering.

## Domain cutover and rollback runbook (post-merge)

Execute this runbook only after merging to the release branch and confirming the
target `private-nest-web` deployment is healthy. Do not touch Vercel, DNS, or
Supabase production settings during code review.

### 1. Pre-cutover audit and snapshot (record before any change)

1. **Verify Vercel state on both projects (`private-nest-landing` and `private-nest-web`):**
   - Inspect every live domain and alias attached to each Vercel project, the
     Vercel project ID/name, team/account owner, and the exact Production
     deployment URL and Git commit SHA currently serving traffic.
   - Confirm Vercel account/team permissions to retain or transfer the
     `private-nest.vercel.app` alias **before** deciding between keeping the
     `.vercel.app` alias vs migrating to a custom domain with DNS records.
2. **Capture a read-only rollback snapshot** (store securely outside Git):
   - Current production deployment URL + commit SHA for both projects.
   - Current Vercel domain/alias bindings on both projects.
   - Current DNS records (A, AAAA, CNAME, TXT) and TTLs if using a custom domain.
   - Current Vercel Production environment variables (`NEXT_PUBLIC_APP_URL`,
     `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
     `NEXT_PUBLIC_APP_STORE_PROVIDER_TOKEN`, `NEXT_PUBLIC_ANALYTICS_ENDPOINT`).
   - Current Supabase Auth settings: **Site URL**, full **Redirect URLs**
     allowlist, and the **Reset Password** email template body.
3. **Check user-facing cutover impacts:**
   - Auth cookies are host-scoped; moving web users to a new origin can require
     signing in again.
   - Review already-issued invite URLs (`<old-origin>/invite/<token>`) and
     in-flight recovery emails to decide whether the old origin must remain in
     the Supabase redirect allowlist during the transition window.

### 2. Staged cutover sequence

1. **Stabilize target deployment first:** deploy the merged `private-nest-web`
   commit and verify the preview/project deployment serves `/`, `/privacy`,
   `/terms`, `/support`, `/login`, and `/home` (redirecting guests to `/login`)
   without 5xx errors.
2. **Set final `NEXT_PUBLIC_APP_URL` and redeploy:** update Production
   `NEXT_PUBLIC_APP_URL` to the final public origin (for example
   `https://private-nest.vercel.app` or the chosen custom domain), then trigger
   a **fresh Production build and deploy** so every compiled `NEXT_PUBLIC_*`
   reference (canonicals, OG/Twitter, `robots.txt`, `sitemap.xml`, JSON-LD,
   callback URLs, and invite links) matches the final origin. Never switch
   traffic before this redeploy finishes green.
3. **Update Supabase Auth configuration:**
   - Set **Site URL** to `<final-origin>`.
   - Add `<final-origin>` and `<final-origin>/auth/callback` to **Redirect URLs**.
   - **Keep the previous origin callback URL(s)** in **Redirect URLs** during
     transition if legacy invite/recovery links or fallback traffic still need
     them.
   - Confirm the **Reset Password** email template uses:
     `<final-origin>/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=%2Freset-password`.
   - Confirm invite links created on `<final-origin>` resolve to
     `<final-origin>/invite/<48-hex>` and existing old-origin invite links are
     accounted for.
4. **Switch traffic:** reassign the verified Vercel `.vercel.app` alias or
   update custom-domain DNS records to point to the stabilized
   `private-nest-web` deployment, then confirm TLS certificate issuance and
   HTTPS reachability.

### 3. Post-cutover smoke checklist

Run all six checks against `<final-origin>` immediately after traffic switches:

- **Guest:** open `/` at 320 px and 1440 px; confirm all sections, WebP
  screenshots, logo, App Store (`6779894095`) and Google Play (`app.homemind`)
  links/QRs render without errors; confirm header and CTA link to `/login` and
  `/register`; confirm `/home` redirects to `/login?next=/home`.
- **Sign-in:** sign in with a test account; reload `/` and confirm header and
  CTA lead to `/home`; verify `/home`, `/memories`, and `/account` load.
- **Recovery:** trigger a recovery email and confirm the `token_hash` callback
  lands on `/reset-password`; confirm a bare `/auth/callback` (missing
  `code`/`token_hash`) redirects to `/login?auth_error=1`.
- **Invite:** open `/invite/<valid-token>` and `/invite/<invalid-token>` and
  verify preview state, confirmation gate, and mobile `homemind://` handoff.
- **Legal & legacy locale URLs:** confirm `/privacy`, `/terms`, and `/support`
  return `200` with complete sections, updated date, `/#faq`, and
  `mailto:trong.doanngoc2023@gmail.com`; confirm `/{vi,en}` and
  `/{vi,en}/{privacy,terms,support,opengraph-image,twitter-image}` with a test
  query and `Accept-Language: en` return a single `308` to the unprefixed path
  preserving the query and rendering Vietnamese (`lang="vi"`).
- **SEO:** inspect HTML canonicals on `/`, `/privacy`, `/terms`, `/support`;
  confirm `/opengraph-image` and `/twitter-image` return `200` with `1200×630`
  PNG; confirm `/manifest.webmanifest` returns Private Nest, `start_url: "/"`,
  and a `200` icon; confirm `/robots.txt` references `<final-origin>/sitemap.xml`;
  confirm `/sitemap.xml` lists only the four public canonicals; confirm
  parseable JSON-LD (`Organization`, `WebSite`, `SoftwareApplication`,
  `FAQPage`) matches `<final-origin>` and the visible FAQ items.

### 4. Stop conditions

Halt cutover immediately and execute rollback if **any** of the following occur:

- Vercel alias transfer is rejected (ownership/permission error) or custom
  domain TLS certificate fails/mismatches.
- Any post-cutover smoke check fails (5xx errors, auth callback redirecting to
  the wrong origin or failing with `auth_error=1` on a valid flow, broken
  recovery/invite continuity, or mismatched canonical/OG/redirect origin).

### 5. Rollback order (using only the saved pre-cutover snapshot)

Restore components strictly in this order to the exact values captured in Step 1:

1. **Deploy:** re-promote the saved previous production deployment URL/commit on
   Vercel.
2. **Domain / alias:** re-attach the saved Vercel domain/alias back to the
   original Vercel project (`private-nest-landing` or previous target).
3. **DNS** (if modified): restore the saved A/AAAA/CNAME/TXT records and confirm
   resolution.
4. **Environment:** restore the saved `NEXT_PUBLIC_APP_URL` in Vercel Production
   env and redeploy if the target deployment stays live on another host.
5. **Supabase Auth:** restore the saved **Site URL**, **Redirect URLs**
   allowlist, and **Reset Password** email template, then re-verify guest,
   sign-in, and callback behavior on the restored origin.

## Reused mobile contracts

The web app reads the existing mobile schema and does not change it.

- Invites: `get_or_create_crush_invite_token_v2`, `preview_crush_invite`, and
  `accept_crush_invite`. The token is 48 hex characters and lives 14 days.
- Roles: `user_profiles.gender` and `user_profiles.crush_mood_role`, with the
  mobile values `male` and `female`. Gender wins, then `crush_mood_role`, matching
  `crush_member_audience`. Preview `inviter_role_ready` is consumed.
- Couple: `crush_relationships` with `kind = 'pair'`, plus the existing
  `user_profiles` partner select policy.
- Memories: the `memories` table with `photo_uri`, `video_uri`, `poster_uri`,
  `memory_date`, and creator snapshot columns. Existing RLS decides whether the
  viewer is the owner, the couple partner, or a connected family member. Sharing
  badges use the verified partner id when available; otherwise they use neutral
  creator copy, and the detail view notes that visibility follows the existing
  policies.
- Storage: the private `memories-photos` bucket with signed URLs and a 3600 second
  TTL. Avatars use the public `profile-avatars` bucket.
- Mobile deep link: `homemind://crush/join?token=<token>`.

## Invite links and app handoff

- The canonical invite is the HTTPS link `${origin}/invite/<token>`. The origin
  comes from `NEXT_PUBLIC_APP_URL` or the browser, never a hardcoded host.
- The sender card also exposes the existing `homemind://crush/join?token=...`
  link for installed mobile users. The recipient landing offers the same handoff.
- Both links require an explicit confirmation. Nothing accepts automatically, and
  the preview never reveals the inviter's private identity.
- The web sender must have a role before creating a link. If the profile has no
  `gender`/`crush_mood_role`, the card shows a Nam/Nữ picker and saves
  `crush_mood_role` before enabling creation.
- The recipient sees `inviter_role_ready`. If the inviter has no role, the web
  shows a recovery message and a recheck action instead of attempting an accept.
- If the acceptor has no role, `role_required` opens a Nam/Nữ picker, saves
  `crush_mood_role`, and retries the accept once. `partner_role_required` asks the
  inviter to choose a role and offers a recheck.
- If an accept succeeded but its response was lost, the used-invite state offers
  an explicit "I just confirmed, check again" action. It calls the authoritative
  accept RPC and shows the accepted state only when the backend returns
  `already_accepted` for this user. The preview RPC does not expose `accepted_by`,
  so this explicit recheck is the backend-compatible recovery.

## Auth continuity and continuation safety

- `next` is carried through email login, registration, email confirmation,
  password recovery, and OAuth redirect URLs.
- Every continuation is canonicalized against the trusted origin and restricted to
  supported internal paths: `/`, `/home`, `/memories`, `/memories/new`,
  `/memories/<uuid>`, `/account`, `/invite/<48-hex>`, and `/reset-password`.
  Off-site, protocol-relative, `javascript:`, `data:`, unsupported, login-loop,
  and malformed values fall back to `/home`.
- `/auth/callback` requires a verified `code` exchange or a supported
  `token_hash` + `type` verification. A bare callback is not treated as success.
- OAuth completion is bound to the initiated transaction. The browser stores the
  provider in sessionStorage before the redirect; the callback sets a short
  httpOnly `pn_oauth_completed` marker only after a verified code exchange with an
  OAuth identity. The client tracker reads the initiated provider, verifies the
  session identities with `getUser()`, records once, removes the local marker, and
  clears the cookie. Email login and registration clear the initiated marker. The
  account's primary provider is not used.
- Recovery is authorized only by a verified `token_hash` + `type=recovery`. The
  callback writes a short httpOnly recovery state bound to the verified user id and
  session id. The reset page re-verifies that state against server claims, and
  `POST /auth/recovery/reset` re-checks it before writing the password: the
  Supabase-signed claims must match the bound user/session and record an OTP or
  recovery factor (`amr`), so a normal password or OAuth session cannot perform the
  reset by editing client state. The httpOnly, SameSite=Lax, Secure-on-HTTPS cookie
  is cleared on success and by the clear route. The `?method=` query is not trusted
  or used.
- Email template prerequisites: the Reset Password template must use
  `<web-origin>/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`
  with the `next` value URL-encoded. PKCE `code` recovery is not authorized for
  the reset form because it cannot be distinguished from a normal login without an
  untrusted marker. Confirmation may use PKCE `{{ .ConfirmationURL }}` or
  `token_hash` + `type=signup`. The Site URL and redirect allowlist must include
  the web origin and `<web-origin>/auth/callback`. No production Auth
  configuration was changed.

## Single-photo save behavior

- One static photo per save. The file input accepts one file; a desktop drop that
  contains several files uses the first one and shows a notice.
- A client-generated memory UUID is created when the photo is selected and stays
  the same through every upload and row-save retry, page navigation, and reload.
  The owner-bound intent (UUID, uploaded path, frozen payload, first-save baseline)
  is kept in a per-user sessionStorage record. Before any new write after an
  uncertain attempt, the app reads the row by that UUID; only an authoritative
  same-ID read may resolve the draft. A later definitive error cannot resolve an
  earlier uncertain insert, and a conflicting same-ID row allows replacement only
  after that read.
- The Storage path is `${userId}/${memoryId}.${ext}`. Retrying an upload uses the
  same path with `upsert: true`, so an ambiguous successful upload is safe to
  repeat without creating a second object.
- The row is inserted only after the upload succeeds. A failed insert keeps the
  uploaded path and retries the insert without uploading again.
- The draft tracks upload known, row write attempted, outcome unknown, and
  confirmed persisted. While the row outcome is unknown, replace and discard are
  blocked, the editable fields are locked, and retry replays the same UUID, path,
  payload, and first-save baseline. Upload-stage retry stays editable.
- The title, caption, and date snapshot is taken when the row write begins. A
  duplicate key path succeeds only when the persisted row references the same
  `photo_uri` and the same submitted fields; otherwise it is a conflict.
- Success is shown only after the persisted row's `photo_uri` matches the uploaded
  path. The UI reports uploading, uploaded, saving, saved, and error states.
- Static-frame normalization: accepted images are decoded with
  `createImageBitmap`, drawn to a canvas, and exported as a static JPEG before
  upload. GIF is rejected; animated PNG and WebP become their first static frame.
  Picker, drop, and upload share the same `isSupportedImage` and
  `prepareStaticImage` contract.
- First-save analytics resolves an owner-only count at row-write start. An unknown
  count stays unknown, and no first-save event is emitted. The baseline is kept
  through indeterminate and definitive retries of the same UUID, so a retry does
  not turn an existing account into a first save. Deduplication is per
  account/browser; global exactly-once requires a backend event store, which this
  cut does not add.
- Storage objects are retained after a draft is discarded or a row is deleted.
  The web cannot authoritatively prove that no other row references a path without
  a service-role query, so it does not delete committed assets. The UI states this
  limitation; mobile also leaves objects. A future cleanup job can remove orphans.

## Deletion and media cleanup

- Row deletion is owner-scoped in the query (`.eq('user_id', userId)`) and
  confirmed by the returned row. The detail cache is removed and the list/count
  queries are invalidated.
- Storage objects are retained. Under the current backend and RLS the web cannot
  authoritatively check global media references, so it does not delete committed
  assets. The visible result is the row deletion; a future cleanup job can remove
  orphans. No schema change was made.

## Analytics

`src/lib/analytics.ts` keeps a typed event map and an allowlist per event. The
events include invite opened, preview viewed, created, reused, shared, accept
started, accepted, accept reuse, failed, couple connected, login completed,
signup completed, memory created, updated, deleted, and first memory saved.

Invite tokens, email addresses, memory text, and private image URLs are never part
of the payload. Analytics requests use `referrerPolicy: no-referrer` and no
credentials. `couple_connected` is recorded only on a fresh acceptance; reuse is
recorded separately. `invite_created` is recorded only when the issuance RPC says
`created=true`; `invite_reused` covers the other case. OAuth `login_completed` is
recorded only when the initiated provider matches a verified session identity and
the callback marker is present; it is a best-effort single client event, not a
backend exactly-once guarantee.

First-memory analytics resolves an owner-only count at row-write start. If the
count fails, no first-save event is emitted. It is deduplicated per account/browser
with a local marker. Global exactly-once delivery would require a backend event
store or unique constraint, which this cut does not add.

## Security and session scoping

- No service-role key is used in the web app. All reads and writes use the signed
  in user's JWT and existing RLS policies.
- Memory query keys include the verified user id. Sign-out and identity changes
  cancel in-flight queries, clear the query cache, and clear the signed-media
  cache. Partner profile keys include both the viewer id and the partner id;
  invite previews are public and carry no private profile data.
- The signed-media cache is keyed by the viewer id read from the session at query
  start and carries an epoch. A response that resolves after an identity change is
  discarded instead of being shown or cached for the next session. Same-user token
  refresh does not clear the cache. The detail image retry invalidates the failed
  paths and re-signs with the current viewer.
- Sign-out navigates away only on success. A failed sign-out keeps the state and
  shows a retryable error on the header and account controls.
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
  “Email hoặc mật khẩu chưa đúng” message.

Still unverified or unavailable:

- Supabase Auth URL Configuration must include the web origin and
  `<web-origin>/auth/callback`. Provider flags are enabled, but a completed OAuth
  round trip is NOT_RUN without dedicated accounts and confirmed redirects.
- The Reset Password email template must use the verified `token_hash` +
  `type=recovery` link described above. A PKCE `code` recovery link is not
  authorized for the reset form by design. This is an external dashboard
  prerequisite; no production configuration was changed.
- Apple web sign-in needs a configured Services ID and key. The mobile script
  defaults to the `app.homemind.auth` Services ID; confirm the web project’s own.
- Because `mailer_autoconfirm` is `true`, the registration email-confirmation
  state cannot be exercised on this project. The code supports both PKCE and
  token-hash confirmation.
- Dedicated test accounts A, B, and C are not available, so authenticated invite,
  role, profile, partner, and memory-write probes are NOT_RUN.
- The couple-share `memories` SELECT policy is defined in
  `sql/supabase-memories-crush-share.sql` in the mobile repo, not in a migration.
  Confirm it exists on the production project.
- The owner UPDATE policy on `memories-photos` is required for upload retries.
- Storage objects are retained after deletion/discard because the web lacks an
  authoritative global reference check. A future cleanup job can remove orphans.
- Android emulator verification is NOT_RUN: “Android emulator video needs working
  ffmpeg with the libx264 encoder. Install it on the device host's PATH or set
  SERVE_EMU_FFMPEG there, then retry opening the emulator.”

## Sprint 1 acceptance status

| AC   | Implementation                                                                               | Evidence                                                                                                                          |
| ---- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| AC-1 | Web HTTPS invite, web accept, one-photo save, mobile read, owner edit on mobile, web reload. | Partial: web landing, invite terminal states, role/link code, owner-only edit path. Dedicated-account mobile edit/reload NOT_RUN. |
| AC-2 | Shared project, profile bootstrap, partner query, RLS-backed data.                           | Partial: auth health, providers, invalid-credential mapping.                                                                      |
| AC-3 | Continuation, verified callback, idempotent accept, role recovery.                           | Partial: invalid invite on desktop/iOS; server-enforced recovery and template code.                                               |
| AC-4 | Server guard, RLS-only access, 3600 second signed URL TTL.                                   | Partial: anon reads 0 rows, anon signing 400, logged-out redirect.                                                                |
| AC-5 | One photo, stable UUID, write state machine, upload upsert, row check.                       | Implementation complete; live upload/retry NOT_RUN without accounts.                                                              |
| AC-6 | Quality, production build, browser/device checks.                                            | Partial: quality/build/precheck and desktop/iOS smoke; Android NOT_RUN.                                                           |

The full primary scenario, successful mobile-account login, invite acceptance,
OAuth completion, email confirmation, and memory writes remain for verification
with dedicated test accounts. No real user data or production schema change was
used.

## Verification evidence

Run in this worktree on 2026-12-03:

- `bun install --frozen-lockfile` → exit 0.
- `bun run quality` → exit 0.
- `bun run build` with the production `.env.local` → exit 0.
- `PRECHECK_FULL=1 ~/.agent-tools/precheck Private-Nest origin/develop
  ~/.agent-tools/orchestrator/runs/PN-1203-3/cut.md` at HEAD → exit 0.
- Scratch probes: continuation allowlist/fallback, role error distinction,
  recovery-state session and recovery-factor binding, owner-bound draft
  interleavings (ambiguous insert then navigation/retry, later definitive error,
  positive save, upload-failure retry with edited fields), viewer-scoped invite
  keys and stale-completion guards, media viewer-generation invalidation,
  unknown first-save counts, static-frame normalization output with decoded
  size/MIME rejection, date-only formatting in two time zones including invalid
  dates and years below 100, user-scoped memory keys, and analytics
  allowlist/no-referrer → exit 0.
- Browser checks: desktop Chromium and iOS Safari on iPhone 18 Pro – T3
  (iOS 27.2) render the landing, login, and invalid-invite pages. Android is
  NOT_RUN for the ffmpeg reason above.

## Deferred follow-ups (v1.6 risk policy)

These are recorded instead of extending this fix. None can bypass the verified
session, write the wrong owner's row, duplicate a memory, or report a false save.

- **OAuth analytics attribution precision.** A rare multi-provider account can
  attribute a successful OAuth login to another provider already linked to the
  account. The tracker only emits a provider name after a verified callback and
  `getUser()`; it cannot block or alter auth success, and it carries no token,
  email, memory content, or private URL.
- **Uncommon photo-format message polish.** HEIC/HEIF decode failures and
  post-conversion oversize outputs are rejected safely with a useful message;
  only wording for other rare browser/format combinations may stay generic. The
  selection and upload boundaries already enforce type, decoded size, and MIME.
- **Visual retry polish.** The image retry already invalidates viewer-scoped
  signing, bypasses in-flight cache writes, and stays disabled while the fresh
  signing settles. Remaining work is presentation only.
- **Rare date display.** Strict `YYYY-MM-DD` values are now formatted from
  validated fields without a local `Date`; timestamps keep their existing local
  rendering. A rare local-clock transition can still change a timestamp's
  displayed minute, not the stored value or a calendar date.
- **Legacy display-name backfill.** Bootstrap now fills an empty profile name from
  verified metadata and never replaces a name the user already chose. Remaining
  work is historical cleanup for names that were never stored.

## Out of scope

Video creation, Live Photo capture, dates, shared fund, notes, Vault, AI, and
Nest Plus purchases are later cuts. The mobile-to-web invite share flow is out of
Sprint 1. This sprint ships static photo creation and displays existing mobile
video or Live Photo rows through their poster and video fields.
