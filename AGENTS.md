# Private Nest Web — agent guide

Browser companion for the Private Nest mobile app: Next.js 16 App Router, React 19, TypeScript strict, HeroUI React v3, Tailwind CSS v4, TanStack Query, Supabase.

## Commands

```sh
bun install --frozen-lockfile
bun run dev
bun run quality # biome check . && tsc --noEmit
bun run test    # bun test
bun run build
```

CI runs `quality`, `test` and `build`. Bun owns the lockfile; Biome formats and lints.

## UI

- Read [DESIGN.md](./DESIGN.md) before choosing colors, radius, spacing or interaction states. The theme that ships is the lavender `:root` block in [`src/app/globals.css`](./src/app/globals.css).
- Prefer an existing `src/components/ui/` wrapper or a HeroUI component over a new primitive.
- HeroUI is v3, and v2 knowledge does not apply. Read a component's page before using it, from the first source that exists:
  1. `node_modules/@heroui/react/docs/llms.txt`, which matches the installed version (needs `bun install`).
  2. `.heroui-docs/react/`, a git-ignored CLI copy indexed in [`docs/heroui-react-index.md`](./docs/heroui-react-index.md). That file also explains how to refresh it.
  3. <https://heroui.com/react/llms.txt>, the current upstream docs.
- User-facing copy is Vietnamese and goes through `src/lib/i18n.ts`.

## Code

- Put complex view and hook decisions in pure `*.logic.ts` modules with unit tests next to them.
- Model loading, error, empty and unpaired as distinct discriminated-union states wherever they apply.
- Surface storage and boundary failures through the caller's error contract, so callers can recover or retry.
- Use typed Supabase clients and parse external row and RPC payloads with Zod. Keep unchecked casts out of boundary code.
- The mobile app shares this Supabase backend and production is the only environment: no destructive writes, schema or RLS changes without the owner's go-ahead.
