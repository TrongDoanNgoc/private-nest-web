'use client'

import { useState } from 'react'
import { t } from '@/lib/i18n'

type MemoryImageProps = {
  src: string | null | undefined
  alt: string
  className?: string
  onRetry?: () => void
}

export function MemoryImage({ src, alt, className, onRetry }: MemoryImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const failed = Boolean(src) && failedSrc === src

  if (!src || failed) {
    return (
      <div
        aria-label={t('memories.image_locked')}
        className={`flex flex-col items-center justify-center gap-2 bg-surface-secondary text-center text-xs text-muted ${className ?? ''}`}
        role="img"
      >
        <span className="px-4">{t('memories.image_locked')}</span>
        {onRetry ? (
          <button
            className="focus-ring rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground"
            onClick={() => {
              setFailedSrc(null)
              onRetry()
            }}
            type="button"
          >
            {t('memories.image_retry')}
          </button>
        ) : null}
      </div>
    )
  }

  return (
    <img
      alt={alt}
      className={className}
      decoding="async"
      loading="lazy"
      onError={() => setFailedSrc(src)}
      src={src}
    />
  )
}
