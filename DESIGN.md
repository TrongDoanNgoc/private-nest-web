# Private Nest Web — lavender theme contract

Document metadata: `@heroui/react@3.2.8` with `@heroui/styles` · one verified
mode, `lavender` (light) · source of truth `src/app/globals.css` · HeroUI guides
[AGENTS.md](https://heroui.com/en/docs/react/getting-started/agents-md) and
[DESIGN.md](https://heroui.com/en/docs/react/getting-started/design-md).

Use this file as the visual and interaction contract when building Private Nest
Web with HeroUI React `3.2.8`. It keeps the structure of the official HeroUI
`DESIGN.md`, and replaces the token values with the ones that ship in this
repository.

`src/app/globals.css` is the source of truth. HeroUI's default theme lives in
`node_modules/@heroui/styles` inside `@layer base`; Private Nest overrides the
values in an unlayered `:root` block, so the repository values win. Only the
lavender light theme is defined in code: `globals.css` has no `.dark`,
`[data-theme]`, or `@variant` color block, and no component branches on color
mode. Do not invent a dark theme or `dark:` color classes.

## Setup

The CSS entry imports Tailwind, then HeroUI styles, then declares the semantic
mappings and the lavender values:

```css
@import "tailwindcss";
@import "@heroui/styles";

@theme inline {
  --color-background: var(--background);
  --color-surface: var(--surface);
  --color-foreground: var(--foreground);
  --color-border: var(--border);
  /* ...the rest of the semantic mappings... */
  --radius-lg: var(--radius);
}

:root {
  --radius: 0.75rem;
  --background: oklch(97.02% 0.0151 305);
  --accent: oklch(77% 0.13 305);
  --accent-foreground: oklch(15% 0.026 305);
  --focus: oklch(48% 0.18 305);
  /* ...the rest of the palette... */
}
```

Source: `src/app/globals.css:4-88`. The canvas itself is applied in
`@layer base`: `body` sets `background`, `color: var(--foreground)`, and
`font-family: var(--font-sans)`. Pages do not need a `bg-background` wrapper;
use `bg-background` when a section must repaint the canvas over content.

## Design Direction

- Calm, modern, lavender-tinted interfaces with a clear content hierarchy.
- Prefer whitespace, typography, and surface levels over decoration.
- Use one accent for primary actions and reserve status colors for meaning. The
  accent is a light lavender, so text on it is the dark `--accent-foreground`,
  not white.
- Compose interfaces from HeroUI React components and existing
  `src/components/ui/` wrappers before creating a new primitive.
- Keep interactions accessible, keyboard friendly, and visibly focused.
- Semantic tokens are implementation handles; raw oklch values below are for
  design handoff and visual QA only.

## Colors

Use semantic utilities such as `bg-background`, `bg-surface`,
`text-foreground`, and `border-border`. Raw values are listed only to keep design
and code in sync. "Web override" means the value is set in `globals.css`;
"inherited" means Private Nest does not set it and the HeroUI default applies.

Every normal text pairing (including muted text, links, and status feedback)
meets 4.5:1 WCAG AA contrast against its rendered background. Large text meets
at least 3:1. Necessary control borders, status indicators, and focus rings meet
at least 3:1 against adjacent colors.

| Role              | Utilities                                                | CSS variables                                           | Value                                                        | Origin                                            |
| ----------------- | -------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------- |
| Canvas            | `bg-background text-foreground`                          | `--background`, `--foreground`                          | `oklch(97.02% 0.0151 305)`, `oklch(21.03% 0.0059 305)`       | web override                                      |
| Surface           | `bg-surface text-surface-foreground`                     | `--surface`, `--surface-foreground`                     | `oklch(100% 0.01 305)`, `oklch(21.03% 0.01 305)`             | web override                                      |
| Secondary surface | `bg-surface-secondary text-surface-secondary-foreground` | `--surface-secondary`, `--surface-secondary-foreground` | `oklch(95.24% 0.016 305)`, `oklch(21.03% 0.02 305)`          | web override                                      |
| Tertiary surface  | `bg-surface-tertiary text-surface-tertiary-foreground`   | `--surface-tertiary`, `--surface-tertiary-foreground`   | `oklch(93.73% 0.016 305)`, `oklch(21.03% 0.02 305)`          | web override                                      |
| Overlay           | `bg-overlay text-overlay-foreground`                     | `--overlay`, `--overlay-foreground`                     | `oklch(100% 0.0045 305)`, `oklch(21.03% 0.0059 305)`         | web override                                      |
| Backdrop          | `bg-backdrop`                                            | `--backdrop`                                            | `oklch(0% 0 0 / 20%)`                                        | web override (default is 50% black)               |
| Muted content     | `text-muted`                                             | `--muted`                                               | `oklch(47% 0.032 305)`                                       | web override (AA on background and surfaces)      |
| Neutral action    | `bg-default text-default-foreground`                     | `--default`, `--default-foreground`                     | `oklch(94% 0.0151 305)`, `oklch(21.03% 0.0059 305)`          | web override                                      |
| Accent            | `bg-accent text-accent-foreground`                       | `--accent`, `--accent-foreground`                       | `oklch(77% 0.13 305)`, `oklch(15% 0.026 305)`                | web override                                      |
| Accent soft       | `bg-accent-soft text-accent-soft-foreground`             | `--accent-soft`, `--accent-soft-foreground`             | `oklch(92% 0.05 305)`, `oklch(38% 0.12 305)`                 | web override (literal values)                     |
| Success           | `bg-success text-success-foreground`                     | `--success`, `--success-foreground`                     | `oklch(73.29% 0.1993 156.95)`, `oklch(21.03% 0.0059 156.95)` | web override                                      |
| Success feedback  | `text-success-soft-foreground`                           | `--success-soft-foreground`                             | `oklch(42% 0.13 156)`                                        | web override (AA alert title and icon)            |
| Warning           | `bg-warning text-warning-foreground`                     | `--warning`, `--warning-foreground`                     | `oklch(78.19% 0.1633 78.47)`, `oklch(21.03% 0.0059 78.47)`   | web override                                      |
| Warning feedback  | `text-warning-soft-foreground`                           | `--warning-soft-foreground`                             | `oklch(45% 0.12 72)`                                         | web override (AA alert title and icon)            |
| Danger            | `bg-danger text-danger-foreground`                       | `--danger`, `--danger-foreground`                       | `oklch(51% 0.2 27)`, `oklch(99.11% 0 0)`                     | web override (AA field errors and filled buttons) |
| Danger feedback   | `text-danger-soft-foreground`                            | `--danger-soft-foreground`                              | `oklch(48% 0.19 27)`                                         | web override (AA alert title and icon)            |
| Border            | `border-border`                                          | `--border`                                              | `oklch(90% 0.0151 305)`                                      | web override                                      |
| Separator         | `border-separator`                                       | `--separator`                                           | `oklch(82% 0.0151 305)`                                      | web override                                      |
| Focus             | `outline-focus`, `ring-focus`                            | `--focus`                                               | `oklch(48% 0.18 305)`                                        | web override (>= 3:1 adjacent contrast)           |
| Link              | `text-link`                                              | `--link`                                                | `oklch(44% 0.16 308)`                                        | web override (AA inline links)                    |
| Field             | `bg-field text-field-foreground`                         | `--field-background`, `--field-foreground`              | `oklch(100% 0.0076 305)`, `oklch(21.03% 0.0059 305)`         | web override                                      |
| Field border      | `border-field-border`                                    | `--field-border`, `--field-border-width`                | `oklch(59% 0.03 305)`, `1px`                                 | web override (>= 3:1 control boundary)            |
| Field placeholder | `text-field-placeholder`                                 | `--field-placeholder`                                   | `var(--muted)`                                               | declared with the default value                   |

Source: `src/app/globals.css:41-88`; defaults are in
`node_modules/@heroui/styles/dist/themes/default/variables.css`.

Hover, secondary, tertiary, and inverse colors are derived by HeroUI with
`color-mix()` and are not overridden here. Use the semantic utilities instead of
recreating the formulas: `bg-accent-hover`, `bg-surface-hover`,
`border-border-secondary`, `border-separator-secondary`,
`bg-background-secondary`, and so on. Because `--accent`, `--border`, and
`--surface` changed, those derived colors follow the lavender values
automatically; the mix ratios stay at the HeroUI defaults.

The palette primitives (`--white`, `--black`, `--snow`, `--eclipse`) are
inherited from HeroUI and are not part of the product palette. Use semantic
tokens, not these primitives or raw `gray-*`/`blue-*` classes.

## Typography

`--font-sans` is declared in `@theme inline` as the system UI stack
(`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue",
Arial, "Noto Sans", sans-serif`). No webfont is loaded and `layout.tsx` has no
`next/font` import. Source: `src/app/globals.css:5-7, 106`.

Use Tailwind's type scale; the repository's established hierarchy is:

| Role          | Classes                                                                         | Example                     |
| ------------- | ------------------------------------------------------------------------------- | --------------------------- |
| Page hero     | `text-4xl leading-[1.08] font-semibold tracking-tight` with `sm:text-5xl`       | landing title               |
| Page title    | `text-2xl font-semibold tracking-tight` with `sm:text-3xl`                      | `PageHeader`, `AuthCard`    |
| Section title | `text-lg font-semibold` or `text-base font-semibold`                            | panel and card headings     |
| Body          | `text-base` or `text-sm`, `text-muted` for supporting copy                      | descriptions                |
| Eyebrow       | `text-xs font-semibold tracking-[0.18em] uppercase text-accent-soft-foreground` | `PageHeader`, `AuthCard`    |
| Micro label   | `text-[11px]` or `text-xs`                                                      | header tagline, video badge |
| Action label  | `text-sm font-medium` or `font-semibold`                                        | links and buttons           |

- Primary content uses `text-foreground`; supporting copy uses `text-muted`.
- Keep headings in sentence case and body lines constrained (`max-w-xl`,
  `max-w-2xl`).
- Set text color on the element that renders the text.

Source: `src/app/page.tsx`, `src/components/ui/PageHeader.tsx`,
`src/components/ui/PublicShell.tsx`, `src/components/ui/AppHeader.tsx`.

## Iconography

UI glyphs use Gravity UI Icons (`@gravity-ui/icons`) through the shared
`src/components/ui/Icon.tsx` wrapper.

- Geometry: `viewBox="0 0 24 24"`, `fill="none"`, `stroke="currentColor"`,
  `strokeWidth={1.75}`, round stroke caps and joins.
- Sizes: `size="md"` (`size-5`, 20 CSS px) is the default for controls, buttons,
  and navigation actions; `size="sm"` (`size-4`, 16 CSS px) fits compact inline
  metadata, links, and alert indicators; `size="lg"` (`size-6`, 24 CSS px) fits
  empty states and section headers.
- Color: inherit semantic text color (`text-foreground`, `text-muted`,
  `text-accent-foreground`, `text-accent-soft-foreground`, or status
  `-soft-foreground`). Never hardcode UI icon colors.
- Pairing: pair icons with visible Vietnamese text wherever practical so meaning
  does not depend on glyph recognition alone.

### Standard icon names by role

| Role                      | Icon name                     | Typical placement                     |
| ------------------------- | ----------------------------- | ------------------------------------- |
| Brand mark                | `Heart`                       | `PublicShell`, `AuthCard`, badges     |
| Back navigation           | `ArrowLeft`                   | back links, auth header return        |
| Forward or continue       | `ArrowRight`                  | secondary inline links                |
| Create or add             | `Plus`                        | create memory, create invite          |
| Error or warning feedback | `CircleAlert`                 | `Alert` (`danger`, `warning`)         |
| Success feedback          | `CircleCheck`                 | `Alert` (`success`), confirmed states |
| Empty memories or photo   | `Image`                       | empty memory states, feature cards    |
| Upload or capture photo   | `Camera`                      | photo pickers, upload actions         |
| Date or timeline          | `Calendar`                    | memory date metadata                  |
| Email or resend           | `Mail`                        | forgot password, check-email states   |
| Security or password      | `Lock`                        | reset password, private-space badge   |
| Recovery or key           | `KeyRound`                    | password recovery entry               |
| Sign in / register / out  | `LogIn`, `UserPlus`, `LogOut` | auth actions, session controls        |
| Account or profile        | `User`                        | profile and account navigation        |
| Home                      | `Home`                        | primary home navigation               |
| Invite link               | `Link`                        | invite sharing and copy cards         |
| Copy and copied           | `Copy`, `Check`               | clipboard actions                     |
| Retry or refresh          | `RefreshCw`                   | resend confirmation, retry states     |
| Edit and delete           | `Pencil`, `Trash2`            | memory and profile mutations          |
| External link             | `ExternalLink`                | links that open outside the app       |
| Mobile menu toggle        | `Menu`, `X`                   | responsive drawer toggle              |
| Permissions and trust     | `ShieldCheck`                 | privacy and access guarantees         |

### Icon accessibility and control states

- **Decorative and paired icons:** omit `label` on `<Icon name="..." />`. It
  renders `aria-hidden="true"` and `focusable="false"` so assistive technology
  reads only the paired visible text.
- **Standalone meaningful icons:** pass a localized Vietnamese `label={t(...)}`.
  `<Icon>` sets `role="img"` and `aria-label={label}`.
- **Icon-only interactive controls:** wrap the glyph in a real HeroUI `Button`
  (`isIconOnly`) or `Link` with a localized Vietnamese `aria-label={t(...)}`, and
  leave the inner `<Icon>` hidden (`aria-hidden="true"`).
- **Control state semantics:** expose state on the interactive control itself,
  never on the SVG:
  - Current navigation destination: `aria-current="page"`.
  - Expandable menu or disclosure trigger: `aria-expanded={isOpen}`.
  - Toggle button: `aria-pressed={isSelected}`.
  - Pending async action: `isPending` and `aria-busy={isPending || undefined}`
    together with `isDisabled` (or HeroUI `Button`'s `isPending` guard) so double
    submission is blocked while screen readers announce busy state.

### Provider brand marks

OAuth provider marks live in `ProviderMark` inside `src/components/ui/Icon.tsx`,
separate from the outline UI icon family.

- Always pair `ProviderMark` with the visible provider label (`Google`, `Apple`,
  `Facebook`) and keep the mark `aria-hidden="true"`.
- Follow each provider's brand guidance: Google uses its four-color `G` mark on a
  light surface (`bg-surface`), Apple uses a monochrome mark matching the button
  foreground, and Facebook uses its official `#1877F2` circle with a white `f`.
- Never recolor multi-color provider marks with UI tokens. If an approved mark is
  unavailable for a new provider, render the visible provider label alone.

## Layout

The spacing base is inherited `--spacing: 0.25rem`, so Tailwind spacing
utilities follow a 4px rhythm. Private Nest defines no second spacing scale.

- `app-shell` is the page container: `max-width: 72rem`, `padding-inline: 1rem`,
  centered. Use it for page sections, not for cards.
- Every page maintains zero horizontal overflow (`scrollWidth <= clientWidth`) at
  both 320 CSS px and 1440 CSS px. Wrap flex children that hold long strings or
  environment keys with `min-w-0`; `.alert__content` and `.alert__description`
  enforce `min-width: 0` and `overflow-wrap: anywhere` in `globals.css`.
- The landing sections use `py-10 sm:py-14 lg:py-20` and stack hero message and
  CTA ahead of the preview at 320 CSS px, then place them side by side in
  `app-shell` at 1440 CSS px.
- Auth forms stay centered within `max-w-md` (`28rem` maximum) inside
  `PublicShell` with `p-5 sm:p-8` card padding.
- Cards and panels use `p-4`, `p-5`, `p-6`, or `p-8` at wide widths; keep child
  gaps at `gap-1` to `gap-5`.
- Both `PublicShell` and `AppHeader` use an `h-16` sticky header with
  `border-b border-border/70` and a translucent blurred background. Keep header
  brand and links single-line (`whitespace-nowrap`) so 320 CSS px viewports never
  clip or overlap.
- Breakpoints are the Tailwind defaults; the codebase uses `sm`, `md`, and `lg`.
- Keep related controls grouped and avoid stacking parent and child padding in
  the same direction.

Source: `src/app/globals.css:129-135`, `src/components/ui/PublicShell.tsx`,
`src/app/(auth)/layout.tsx`, `src/app/(app)/layout.tsx`,
`src/components/ui/AppHeader.tsx`.

## Shapes

The radius base is `--radius: 0.75rem` (12px), a web override of HeroUI's
`0.5rem`. All scale values are inherited formulas of that base:

| Utility                 | Formula                      | Private Nest value |
| ----------------------- | ---------------------------- | ------------------ |
| `rounded-xs`            | `calc(var(--radius) * 0.25)` | 3px                |
| `rounded-sm`            | `calc(var(--radius) * 0.5)`  | 6px                |
| `rounded-md`            | `calc(var(--radius) * 0.75)` | 9px                |
| `rounded-lg`            | `calc(var(--radius) * 1)`    | 12px               |
| `rounded-xl`            | `calc(var(--radius) * 1.5)`  | 18px               |
| `rounded-2xl`           | `calc(var(--radius) * 2)`    | 24px               |
| `rounded-3xl`           | `calc(var(--radius) * 3)`    | 36px               |
| `rounded-4xl`           | `calc(var(--radius) * 4)`    | 48px               |
| field (`rounded-field`) | `calc(var(--radius) * 1.5)`  | 18px               |

- Pills, chips, avatars, and icon buttons use `rounded-full`.
- Icons and small tiles use `rounded-2xl` (24px); media cards use `rounded-3xl`.
- `card-soft` is a local utility with a fixed `border-radius: 1.25rem` (20px),
  outside the `--radius` scale. Use it for its shape only when you also want its
  translucent surface and blur; otherwise prefer `rounded-2xl`/`rounded-3xl`.
- Nested media should have a visibly smaller radius than its container.

Source: `src/app/globals.css:38, 42, 137-143`; radius mapping in
`node_modules/@heroui/styles/dist/themes/shared/theme.css`.

## Elevation and Depth

- `shadow-surface`, `shadow-overlay`, and `shadow-field` are inherited from
  HeroUI's default light shadows and are available through `@heroui/styles`.
- `card-soft` defines its own elevation: `0 18px 40px -28px oklch(30% 0.08 305 /
  45%)`, a 1px `--border`, a surface at 88% opacity, and `backdrop-filter:
  blur(10px)`.
- `MemoryCard` and other HeroUI `Card` instances use the component's own surface;
  do not stack an extra custom shadow on top.
- Prefer surface level and spacing over shadows for hierarchy, and use borders
  sparingly.

## Components

- **Buttons:** use `Button` from `@heroui/react` with its semantic variants.
  `primary` is the main action, `secondary` an alternative, `outline` for
  bordered controls such as OAuth provider buttons, and `ghost`/`tertiary` for
  low emphasis. Keep one filled primary action per context. Press handlers use
  `onPress`, not `onClick`.
- **Cards:** use HeroUI `Card` for content cards (`MemoryCard`, landing preview)
  and `card-soft` for local panels such as `AuthCard` and `StatePanel`. Both use
  `gap-*` and padding utilities; do not recreate card borders and radii by hand
  when a component or `card-soft` already provides them.
- **Forms:** compose the HeroUI field parts (`TextField`, `Input`, `Label`,
  `Description`, `FieldError`) through `ControlledField` so validation, focus,
  placeholder, and error states stay consistent. The current form input uses
  `variant="secondary"` with a visible 1px `--field-border`.
- **Status:** use `Alert` (with `role="alert"` for errors/warnings, `role="status"`
  for confirmations, and `CircleAlert`/`CircleCheck` icons) for inline messages
  and `Spinner` for loading. Error, empty, and loading panels go through
  `StatePanel`.
- **Overlays:** use HeroUI `Modal` (and its documented parts) so focus trapping,
  dismissal, and keyboard behavior stay intact.
- **Media:** `Avatar` with `Avatar.Image` and `Avatar.Fallback`; `MemoryImage`
  wraps the Next image usage for signed URLs; local marketing media uses
  `next/image` with explicit `width`, `height`, responsive `sizes`, and
  localized `alt` text.
- **Layout chrome:** `PublicShell`, `AppHeader`, `AppFooter`, `PageHeader`, and
  `app-shell` encode the public/auth shell, signed-in header, footer, page
  heading, and container patterns.
- Compose exported parts with dot notation; put layout classes on the root and
  text color on the text part.

## Interaction and Accessibility

- Every interactive element keeps a visible, unclipped focus indicator at least
  2 CSS px thick with at least 3:1 contrast against adjacent colors.
- HeroUI's `@utility focus-ring` is an internal building block used inside
  `@utility status-focused` on `:focus-visible`. Do not redefine `@utility
  focus-ring` in `globals.css`, because doing so collides with HeroUI's utility
  and paints a permanent ring at rest. Instead, `globals.css` scopes `.focus-ring`
  in `@layer utilities` to clear `--tw-ring-shadow` and `--tw-ring-offset-shadow`
  at rest and paint a `2px solid var(--focus)` outline (`2px` offset) only on
  `:focus-visible` and `[data-focus-visible="true"]`.
- Never remove the focus outline or replace it with a hover-only style. Do not
  suppress `:focus-visible` on custom controls.
- Keep keyboard operation: use real buttons, links, and HeroUI/React Aria
  components (`Button`, `Modal`, `TextField`) instead of clickable `div`s, and
  preserve their keyboard, validation, and disabled behavior.
- The disabled state uses the inherited `--disabled-opacity: 0.5` and
  `--cursor-disabled: not-allowed`; do not make disabled controls interactive.
- Selection uses `--accent-soft` with `--accent-soft-foreground`;
  `scroll-behavior: smooth` is set on `html`.
- Use motion to clarify state changes only. Existing patterns are short
  `transition-colors`/`transition-transform` with `hover:-translate-y-0.5` or a
  `scale-[1.02]` media zoom; do not animate layout or add decorative loops.
- Component-local Motion entrances (full-screen memory image open and accepted
  local photo preview) animate only `opacity` and `scale` briefly on the media
  element, leave HeroUI overlays and controls in charge of focus and dismissal,
  and disable all added effects (including opacity tweens) under
  `prefers-reduced-motion: reduce`.

Source: `src/app/globals.css:90-156`.

## Do

- Use semantic tokens and utilities (`bg-background`, `bg-surface`,
  `text-foreground`, `border-border`, `border-field-border`, `text-muted`,
  `text-link`, `bg-accent-soft`).
- Use HeroUI components, `Icon`, and `src/components/ui/` wrappers before writing
  custom primitives.
- Establish hierarchy with content order, spacing, type, and surface level.
- Reserve accent for meaningful emphasis and keep status colors semantic.
- Keep focus visible only on focus-visible, keyboard paths working, and
  Vietnamese labels on every control.
- Read the installed docs before using an unfamiliar component (see
  [`AGENTS.md`](./AGENTS.md) for the lookup order).

## Don't

- Don't hardcode UI colors, shadows, or radii when a token or utility exists.
- Don't use raw neutral palette classes such as `gray-*` where a semantic
  surface or content token applies.
- Don't branch component code by color mode or add a dark lavender theme; only
  the light `:root` theme exists in code.
- Don't use color alone to communicate state or hierarchy.
- Don't mix unrelated radius, padding, or elevation systems in one view.
- Don't make static content look interactive with hover or pressed effects.
- Don't bypass HeroUI interaction behavior with inaccessible custom markup.
- Don't patch `node_modules`; restyle through tokens and classes.

## Agent guides

- [AGENTS.md guide](https://heroui.com/en/docs/react/getting-started/agents-md)
  (Preview) — how to generate and maintain the HeroUI docs index that
  [`AGENTS.md`](./AGENTS.md) uses.
- [DESIGN.md guide](https://heroui.com/en/docs/react/getting-started/design-md)
  (Preview) — the official template this file follows.

## Source of Truth

Private Nest Web (`develop`):

- CSS entry, `@theme inline` mappings, lavender `:root` values, `app-shell`,
  `card-soft`, `.focus-ring`: `src/app/globals.css`
- Shared outline icon family and provider marks: `src/components/ui/Icon.tsx`
- Public/auth shell: `src/components/ui/PublicShell.tsx`
- Document shell, language, metadata, viewport theme color: `src/app/layout.tsx`
- Component usage: `src/app/page.tsx`, `src/components/ui/*`,
  `src/features/*/components/*`
- Dependencies and HeroUI version: `package.json`

HeroUI React `3.2.8` (inherited defaults and formulas):

- Installed docs index: `node_modules/@heroui/react/docs/llms.txt`
- Default theme variables:
  https://github.com/heroui-inc/heroui/blob/v3/packages/styles/themes/default/variables.css
- Tailwind token mappings:
  https://github.com/heroui-inc/heroui/blob/v3/packages/styles/themes/shared/theme.css
- Theming for agents:
  https://heroui.com/en/docs/react/getting-started/theming-for-agents
- Design principles:
  https://heroui.com/en/docs/react/getting-started/design-principles

When this file and the installed package disagree on an inherited formula,
follow the installed `@heroui/react@3.2.8`. When they disagree on a Private Nest
override, follow `src/app/globals.css`.
