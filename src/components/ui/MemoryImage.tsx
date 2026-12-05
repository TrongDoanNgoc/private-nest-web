'use client'

import { Button, Spinner } from '@heroui/react'
import { useEffect, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'

type MemoryImageProps = {
  src: string | null | undefined
  alt: string
  className?: string
  placeholderClassName?: string
  placeholderLabel?: string
  isRetrying?: boolean
  onRetry?: () => void
  onLoadStatusChange?: (failed: boolean) => void
}

export function MemoryImage({
  src,
  alt,
  className,
  placeholderClassName,
  placeholderLabel,
  isRetrying = false,
  onRetry,
  onLoadStatusChange,
}: MemoryImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const failed = Boolean(src) && failedSrc === src

  useEffect(() => {
    onLoadStatusChange?.(!src || failed)
  }, [src, failed, onLoadStatusChange])

  if (!src || failed) {
    const label = failed
      ? t('memories.image_locked')
      : (placeholderLabel ?? t('memories.image_locked'))
    return (
      <div
        aria-label={label}
        className={`flex flex-col items-center justify-center gap-2.5 bg-surface-secondary px-4 py-6 text-center text-xs text-muted ${placeholderClassName ?? className ?? ''}`}
        role="img"
      >
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-2xl bg-surface text-muted"
        >
          <Icon name={failed ? 'CircleAlert' : 'Image'} size="md" />
        </span>
        <span className="max-w-xs">{label}</span>
        {onRetry ? (
          <Button
            aria-busy={isRetrying || undefined}
            isDisabled={isRetrying}
            isPending={isRetrying}
            onPress={() => {
              setFailedSrc(null)
              onRetry()
            }}
            size="sm"
            variant="secondary"
          >
            {isRetrying ? (
              <Spinner color="current" size="sm" />
            ) : (
              <Icon name="RefreshCw" size="sm" />
            )}
            {isRetrying ? t('memories.image_retrying') : t('memories.image_retry')}
          </Button>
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
