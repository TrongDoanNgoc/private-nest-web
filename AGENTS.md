# Private Nest Web — agent guide

Private Nest Web is the browser companion for the Private Nest mobile app. It uses
Next.js 16 App Router, React 19, TypeScript strict, HeroUI React `3.2.8`, and
Tailwind CSS v4. Read this file before building or changing UI.

- Visual and interaction contract: [DESIGN.md](./DESIGN.md).
- Theme source of truth: [`src/app/globals.css`](./src/app/globals.css) — the
  lavender `:root` values are the theme that ships today.
- HeroUI version: `@heroui/react` `3.2.8` in `package.json`. HeroUI v2 knowledge
  does not apply to v3.

## Commands

```sh
bun install --frozen-lockfile
bun run dev
bun run quality # biome check . && tsc --noEmit
bun run build
```

Bun owns install and the lockfile. Biome is the formatter and linter.

## Map

- App routes: `src/app/` — `(app)/{account,home,memories}`, `(auth)/{forgot-password,login,register,reset-password}`, `(marketing)/{privacy,support,terms,opengraph-image,twitter-image}`, `auth/{callback,oauth,recovery}`, `invite/[token]`.
- App shell & metadata: `src/app/{layout,providers,loading,error,not-found}.tsx`, `globals.css`, `manifest.ts`, `robots.ts`, `sitemap.ts`, `src/proxy.ts`.
- Features: `src/features/{auth,home,invite,memories}/` (`api/ components/ context/ hooks/ services/ utils/`).
- Shared UI: `src/components/ui/` (wrappers over HeroUI), `src/components/marketing/`.
- Lib & helpers: `src/lib/i18n.ts`, `src/lib/supabase/`, `src/lib/marketing/`, plus `analytics.ts`, `continuation.ts`, `env.ts`, `errors.ts`, `format.ts`, `media.ts`, `navigation.ts`, `recovery.ts`, `searchParams.ts`, `viewer.ts`.

## HeroUI React docs — lookup order

Read the page for a component before you use it. Sources are ordered from the
most version-accurate to the most current; use the first one that exists.

1. `node_modules/@heroui/react/docs/llms.txt` — ships inside `@heroui/react`
   `3.2.8`, so it matches the installed version. Pages are relative to that file:
   `docs/components/*.md`, `docs/guides/*.md`.
2. `.heroui-docs/react/` — local copy produced by the HeroUI CLI (git-ignored).
   See [`docs/heroui-react-index.md`](./docs/heroui-react-index.md) for the
   generated file index (kept out of `AGENTS.md` to stay under the 24 KB rule cap).
3. [https://heroui.com/react/llms.txt](https://heroui.com/react/llms.txt) —
   current upstream documentation.

A fresh checkout has no `node_modules` before `bun install`, and a checkout that
never ran the CLI has no `.heroui-docs/`. When both local sources are absent, the
official URL above is the current upstream documentation and remains the
reference.

### UI-for-agents references

- [LLMs.txt React](https://heroui.com/react/llms.txt) — machine-readable index;
  same URL as lookup step 3.
- [MCP Server](https://heroui.com/en/docs/react/getting-started/mcp-server) —
  published as `@heroui/react-mcp`. Optional: nothing is installed or configured
  in this repo.
- [Agent Skills](https://heroui.com/en/docs/react/getting-started/agent-skills) —
  two skills: `heroui-react` builds UIs with the components, `heroui-theming`
  restyles HeroUI globally or authors a full theme.
- [Theming](https://heroui.com/en/docs/react/getting-started/theming-for-agents)
  — official theming guidance for agents. This repo's verified overrides are in
  `src/app/globals.css` and described in [DESIGN.md](./DESIGN.md).
- [AGENTS.md](https://heroui.com/en/docs/react/getting-started/agents-md)
  (Preview) — HeroUI's guide to the generator behind
  [`docs/heroui-react-index.md`](./docs/heroui-react-index.md).
- [DESIGN.md](https://heroui.com/en/docs/react/getting-started/design-md)
  (Preview) — HeroUI's guide to the template behind this repo's `DESIGN.md`.

These links are enough to look up API and design guidance on a fresh checkout; no
local MCP server or installed skill is required.

## Refreshing the HeroUI docs and index

Run the CLI in a temporary checkout of the same base branch, then replace the
block between `<!-- HEROUI-REACT-AGENTS-MD-START -->` and
`<!-- HEROUI-REACT-AGENTS-MD-END -->` inside `docs/heroui-react-index.md`:

```sh
# in a temporary checkout of the base branch
HEROUI_ANALYTICS_DISABLED=1 npx heroui-cli@latest agents-md --react --output AGENTS.md
```

- Copy `.heroui-docs/` from the temporary checkout (`cp -R <tmp-checkout>/.heroui-docs .`)
  if needed; keep `.heroui-docs/` in `.gitignore` (never committed).
- Verify: `git check-ignore .heroui-docs/react/` prints the path, and
  `git ls-files -- .heroui-docs/` prints nothing.

## Working agreements

- User-facing copy is Vietnamese and goes through `src/lib/i18n.ts`.
- Prefer an existing `src/components/ui/` wrapper or a HeroUI component over a
  new primitive.
- Read [DESIGN.md](./DESIGN.md) before choosing colors, radius, spacing, or
  interaction states.

## Codebase conventions

- Put complex view and hook decisions in pure `*.logic.ts` modules with unit tests. Run `bun run test` locally and in CI.
- Model loading, error, empty, and unpaired as distinct discriminated-union states wherever they apply.
- Surface storage and boundary failures through the caller's error contract so callers can recover or retry.
- Use typed Supabase clients and parse external row and RPC payloads with Zod. Keep unchecked casts out of boundary code.
- Keep Next App Router, Supabase SSR and RLS, TanStack Query, HeroUI, and the visual contract in [DESIGN.md](./DESIGN.md).
