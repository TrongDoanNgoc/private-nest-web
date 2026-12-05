import {
  ArrowLeft,
  ArrowRight,
  ArrowRightFromSquare,
  ArrowRightToSquare,
  ArrowsRotateRight,
  ArrowUpRightFromSquare,
  Bars,
  Calendar,
  Camera,
  Check,
  CircleCheck,
  CircleExclamation,
  Copy,
  Envelope,
  Heart,
  House,
  Key,
  Link,
  Lock,
  Pencil,
  Person,
  PersonPlus,
  Picture,
  Plus,
  ShieldCheck,
  TrashBin,
  Xmark,
} from '@gravity-ui/icons'

export type IconSize = 'sm' | 'md' | 'lg'

export type ProviderMarkName = 'google' | 'apple' | 'facebook'

const SIZE_CLASSES: Record<IconSize, string> = {
  sm: 'size-4',
  md: 'size-5',
  lg: 'size-6',
}

const ICONS = {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  CircleAlert: CircleExclamation,
  CircleCheck,
  Copy,
  ExternalLink: ArrowUpRightFromSquare,
  Heart,
  Home: House,
  Image: Picture,
  KeyRound: Key,
  Link,
  Lock,
  LogIn: ArrowRightToSquare,
  LogOut: ArrowRightFromSquare,
  Mail: Envelope,
  Menu: Bars,
  Pencil,
  Plus,
  RefreshCw: ArrowsRotateRight,
  ShieldCheck,
  Trash2: TrashBin,
  User: Person,
  UserPlus: PersonPlus,
  X: Xmark,
}

export type IconName = keyof typeof ICONS

type IconProps = {
  name: IconName
  size?: IconSize
  label?: string
  className?: string
}

export function Icon({ name, size = 'md', label, className }: IconProps) {
  const classes = ['shrink-0', SIZE_CLASSES[size], className].filter(Boolean).join(' ')
  const a11yProps = label
    ? { 'aria-label': label, role: 'img' as const }
    : { 'aria-hidden': true as const }

  const Glyph = ICONS[name]

  return <Glyph {...a11yProps} className={classes} focusable="false" />
}

type ProviderMarkProps = {
  provider: ProviderMarkName
  className?: string
}

export function ProviderMark({ provider, className }: ProviderMarkProps) {
  const classes = ['size-5 shrink-0', className].filter(Boolean).join(' ')

  if (provider === 'google') {
    return (
      <svg aria-hidden="true" className={classes} focusable="false" viewBox="0 0 24 24">
        <path
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
          fill="#4285F4"
        />
        <path
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
          fill="#34A853"
        />
        <path
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62Z"
          fill="#FBBC05"
        />
        <path
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53Z"
          fill="#EA4335"
        />
      </svg>
    )
  }

  if (provider === 'apple') {
    return (
      <svg aria-hidden="true" className={classes} focusable="false" viewBox="0 0 24 24">
        <path
          d="M16.365 12.695c-.022-2.286 1.864-3.385 1.949-3.438-1.062-1.553-2.715-1.766-3.303-1.79-1.404-.143-2.742.828-3.456.828-.714 0-1.816-.807-2.985-.786-1.535.023-2.952.893-3.742 2.267-1.595 2.768-.408 6.868 1.146 9.115.76 1.098 1.665 2.332 2.855 2.288 1.146-.046 1.579-.741 2.964-.741 1.384 0 1.774.741 2.985.718 1.233-.023 2.014-1.12 2.768-2.221.873-1.276 1.233-2.512 1.254-2.576-.028-.012-2.411-.925-2.435-3.664ZM14.088 5.983c.632-.765 1.058-1.829.941-2.883-.91.037-2.011.606-2.663 1.37-.585.676-1.098 1.759-.961 2.796 1.015.079 2.052-.517 2.683-1.283Z"
          fill="currentColor"
        />
      </svg>
    )
  }

  return (
    <svg aria-hidden="true" className={classes} focusable="false" viewBox="0 0 24 24">
      <circle cx="12" cy="12" fill="#1877F2" r="10" />
      <path
        d="M15.42 15.13 15.88 12h-2.88V9.97c0-.86.42-1.69 1.76-1.69h1.36V5.61s-1.24-.21-2.42-.21c-2.47 0-4.08 1.5-4.08 4.21V12H7v3.13h2.62v7.58a10.2 10.2 0 0 0 3.38 0v-7.58h2.42Z"
        fill="#FFFFFF"
      />
    </svg>
  )
}
