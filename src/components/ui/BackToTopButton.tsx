'use client'

import { Button } from '@heroui/react'
import { Icon } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'

export function BackToTopButton() {
  return (
    <Button
      className="min-h-11 w-fit"
      onPress={() => {
        document.querySelector<HTMLAnchorElement>('header a[href]')?.focus({ preventScroll: true })
        window.scrollTo({ top: 0 })
      }}
      size="sm"
      type="button"
      variant="tertiary"
    >
      <Icon className="rotate-90" name="ArrowLeft" size="sm" />
      {t('marketing.footer_back_to_top')}
    </Button>
  )
}
