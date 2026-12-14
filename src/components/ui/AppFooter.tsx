import Image from 'next/image'
import Link from 'next/link'
import {
  FacebookGlyph,
  InstagramGlyph,
  LinkedInGlyph,
  XGlyph,
} from '@/components/marketing/MarketingIcon'
import { BackToTopButton } from '@/components/ui/BackToTopButton'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'

const SOCIAL_LINKS = [
  {
    id: 'linkedin',
    label: 'LinkedIn',
    href: SITE_CONFIG.social.linkedin,
    Glyph: LinkedInGlyph,
  },
  {
    id: 'facebook',
    label: 'Facebook',
    href: SITE_CONFIG.social.facebook,
    Glyph: FacebookGlyph,
  },
  {
    id: 'instagram',
    label: 'Instagram',
    href: SITE_CONFIG.social.instagram,
    Glyph: InstagramGlyph,
  },
  {
    id: 'x',
    label: 'X (Twitter)',
    href: SITE_CONFIG.social.x,
    Glyph: XGlyph,
  },
] as const

export function AppFooter() {
  const year = new Date().getFullYear()

  return (
    <footer className="border-t border-border/70 py-8">
      <div className="app-shell flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <Link
            className="focus-ring inline-flex w-fit items-center gap-2.5 rounded-xl py-0.5 text-sm font-semibold text-foreground"
            href="/"
          >
            <Image
              alt=""
              className="size-8 shrink-0 rounded-xl object-contain"
              height={32}
              loading="eager"
              src={SITE_CONFIG.icon}
              width={32}
            />
            <span>{SITE_CONFIG.name}</span>
          </Link>
          <p className="text-xs text-muted">
            © {year} {SITE_CONFIG.name}. {t('marketing.footer_rights')}
          </p>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
          <nav
            aria-label={t('marketing.footer_legal_nav')}
            className="flex flex-wrap items-center gap-x-5 gap-y-2"
          >
            {SITE_CONFIG.footerLinks.map((link) => (
              <Link
                className="focus-ring rounded-sm text-sm text-muted transition-colors hover:text-foreground"
                href={link.href}
                key={link.id}
              >
                {t(link.labelKey)}
              </Link>
            ))}
          </nav>

          <nav aria-label={t('marketing.footer_social_nav')} className="flex items-center gap-1">
            {SOCIAL_LINKS.map(({ id, label, href, Glyph }) => (
              <a
                aria-label={label}
                className="focus-ring inline-flex size-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface-secondary hover:text-foreground"
                href={href}
                key={id}
                rel="noopener noreferrer"
                target="_blank"
              >
                <Glyph />
              </a>
            ))}
          </nav>

          <BackToTopButton />
        </div>
      </div>
    </footer>
  )
}
