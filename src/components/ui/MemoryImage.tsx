'use client'

import { useState } from 'react'
import { t } from '@/lib/i18n'

type MemoryImageProps = {
  src: string | null | undefined
  alt: string
  className?: string
}

export function MemoryImage({ src, alt, className }: MemoryImageProps) {
  const [failed, setFailed] = useState(false)

  if (!src || failed) {
    return (
      <div
        aria-label={t('memories.image_locked')}
        className={`flex items-center justify-center bg-surface-secondary text-center text-xs text-muted ${className ?? ''}`}
        role="img"
      >
        <span className="px-4">{t('memories.image_locked')}</span>
      </div>
    )
  }

  return (
    <img
      alt={alt}
      className={className}
      decoding="async"
      loading="lazy"
      onError={() => setFailed(true)}
      src={src}
    />
  )
}
