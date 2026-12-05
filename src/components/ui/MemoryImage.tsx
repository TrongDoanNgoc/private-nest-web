'use client'

import { Button, Spinner } from '@heroui/react'
import { useEffect, useRef, useState } from 'react'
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
  const [retryAttempt, setRetryAttempt] = useState(0)
  const [awaitingRetry, setAwaitingRetry] = useState(false)
  const sawRetryingRef = useRef(false)
  const failed = Boolean(src) && failedSrc === src

  useEffect(() => {
    onLoadStatusChange?.(!src || failed)
  }, [src, failed, onLoadStatusChange])

  useEffect(() => {
    if (!awaitingRetry) return
    if (src && failedSrc && src !== failedSrc) {
      sawRetryingRef.current = false
      setAwaitingRetry(false)
      return
    }
    if (isRetrying) {
      sawRetryingRef.current = true
      return
    }
    if (sawRetryingRef.current) {
      sawRetryingRef.current = false
      setAwaitingRetry(false)
      setFailedSrc(null)
      setRetryAttempt((attempt) => attempt + 1)
    }
  }, [awaitingRetry, failedSrc, isRetrying, src])

  function handleRetry() {
    if (!onRetry || isRetrying) return
    sawRetryingRef.current = false
    setAwaitingRetry(true)
    onRetry()
  }

  if (!src || failed) {
    const label = failed
      ? t('memories.image_locked')
      : (placeholderLabel ?? t('memories.image_locked'))
    const containerProps = onRetry ? {} : { 'aria-label': label, role: 'img' as const }

    return (
      <div
        {...containerProps}
        className={`flex flex-col items-center justify-center gap-2.5 bg-surface-secondary px-4 py-6 text-center text-xs text-muted ${placeholderClassName ?? className ?? ''}`}
      >
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-2xl bg-surface text-muted"
        >
          <Icon name={failed ? 'CircleAlert' : 'Image'} size="md" />
        </span>
        <p className="max-w-xs" role={onRetry ? (failed ? 'alert' : 'status') : undefined}>
          {label}
        </p>
        {onRetry ? (
          <Button
            aria-busy={isRetrying || undefined}
            isPending={isRetrying}
            onPress={handleRetry}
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
      key={`${src}:${retryAttempt}`}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      src={src}
    />
  )
}
