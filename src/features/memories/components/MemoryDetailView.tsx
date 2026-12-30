'use client'

import { Alert, Avatar, Button, Modal, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { animate } from 'motion/react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { ControlledField } from '@/components/ui/ControlledField'
import { Icon } from '@/components/ui/Icon'
import { MemoryImage } from '@/components/ui/MemoryImage'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useRelationship } from '@/features/auth/hooks/useProfile'
import { memoryKeys } from '@/features/memories/api/memoryKeys'
import {
  type MemoryEditDivergence,
  type MemoryEditField,
  rebaseMemoryEdit,
} from '@/features/memories/components/memoryEditRebase.logic'
import { isCurrentMemoryReload } from '@/features/memories/components/memoryEditReload.logic'
import {
  useDeleteMemory,
  useMemory,
  useRetryMemoryMedia,
  useUpdateMemory,
} from '@/features/memories/hooks/useMemories'
import {
  acceptMediaRetry,
  beginMediaRetry,
  type MemoryMediaKind,
  type MemoryMediaLoadFailure,
  type MemoryMediaRetryRequest,
  withMediaLoadFailure,
} from '@/features/memories/media.logic'
import {
  emptyMemoryForm,
  type MemoryFormValues,
  memoryFormSchema,
} from '@/features/memories/schema'
import {
  getAccessibleMemory,
  isMemoryUpdateConflict,
  type MemoryUpdateInput,
} from '@/features/memories/services/memory.service'
import {
  buildMemoryUpdatePlan,
  type MemoryEditRevision,
  type MemoryEditValues,
  revisionFromMemory,
} from '@/features/memories/services/memoryUpdate.logic'
import type { Memory } from '@/features/memories/types'
import { toAppError } from '@/lib/errors'
import { formatDate, formatDateTime, initials } from '@/lib/format'
import { t } from '@/lib/i18n'

const eventDay = z.iso.date()
const savedInstant = z.iso.datetime({ offset: true })

const VIEWER_IMAGE_TRANSITION = {
  duration: 0.18,
  ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
}

function subscribeToConnectivity(notify: () => void) {
  window.addEventListener('online', notify)
  window.addEventListener('offline', notify)
  return () => {
    window.removeEventListener('online', notify)
    window.removeEventListener('offline', notify)
  }
}

function subscribeReducedMotion(onStoreChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined
  }
  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  mediaQuery.addEventListener('change', onStoreChange)
  return () => mediaQuery.removeEventListener('change', onStoreChange)
}

function getReducedMotionSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function getReducedMotionServerSnapshot(): boolean {
  return false
}

function resetImageStyles(image: HTMLImageElement) {
  image.style.opacity = ''
  image.style.transform = ''
}

function ViewerImageBody({
  children,
  className,
  isOpen,
  openCount,
  shouldReduceMotion,
}: {
  children: ReactNode
  className: string
  isOpen: boolean
  openCount: number
  shouldReduceMotion: boolean
}) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const pendingCleanupRef = useRef<(() => void) | null>(null)
  const shouldReduceMotionRef = useRef(shouldReduceMotion)
  shouldReduceMotionRef.current = shouldReduceMotion

  useLayoutEffect(() => {
    if (!shouldReduceMotion) return
    pendingCleanupRef.current?.()
    pendingCleanupRef.current = null
  }, [shouldReduceMotion])

  useLayoutEffect(() => {
    pendingCleanupRef.current?.()
    pendingCleanupRef.current = null

    const image = bodyRef.current?.querySelector<HTMLImageElement>('img')
    if (isOpen && image?.complete && image.naturalWidth && image.naturalHeight) {
      setSize({ width: image.naturalWidth, height: image.naturalHeight })
    }
    if (!isOpen || openCount === 0 || shouldReduceMotionRef.current) {
      return
    }

    if (!image) return

    const targetImage = image
    let active = true
    let controls: ReturnType<typeof animate> | null = null

    function detachListeners() {
      targetImage.removeEventListener('load', handleLoad)
      targetImage.removeEventListener('error', handleError)
    }

    function settleImmediately() {
      active = false
      detachListeners()
      if (controls) {
        controls.complete()
        controls.stop()
        controls = null
      }
      resetImageStyles(targetImage)
    }

    function playEntrance() {
      if (!active || !targetImage.isConnected) return
      if (shouldReduceMotionRef.current) {
        settleImmediately()
        return
      }
      const runningControls = animate(
        targetImage,
        { opacity: [0, 1], scale: [0.97, 1] },
        VIEWER_IMAGE_TRANSITION,
      )
      controls = runningControls
      void runningControls.then(() => {
        if (controls !== runningControls) return
        controls = null
        if (pendingCleanupRef.current === settleImmediately) {
          pendingCleanupRef.current = null
        }
      })
    }

    function handleLoad() {
      detachListeners()
      if (!active || !targetImage.isConnected || targetImage.naturalWidth === 0) {
        settleImmediately()
        return
      }
      playEntrance()
    }

    function handleError() {
      settleImmediately()
    }

    pendingCleanupRef.current = settleImmediately

    if (targetImage.complete) {
      if (targetImage.naturalWidth > 0) {
        playEntrance()
      } else {
        settleImmediately()
      }
    } else {
      targetImage.addEventListener('load', handleLoad)
      targetImage.addEventListener('error', handleError)
    }

    return () => {
      settleImmediately()
      if (pendingCleanupRef.current === settleImmediately) {
        pendingCleanupRef.current = null
      }
    }
  }, [isOpen, openCount])

  return (
    <Modal.Body className={className} ref={bodyRef}>
      <section
        aria-label={t('memories.zoom_area')}
        className="focus-ring min-h-0 w-full flex-1 overflow-auto overscroll-contain [container-type:size]"
        onLoadCapture={(event) => {
          const img = event.target
          if (img instanceof HTMLImageElement && img.naturalWidth && img.naturalHeight) {
            setSize({ width: img.naturalWidth, height: img.naturalHeight })
          }
        }}
        onErrorCapture={() => {
          setSize(null)
          setZoom(1)
        }}
        tabIndex={zoom > 1 ? 0 : undefined}
      >
        <div
          className="flex min-h-full w-max min-w-full items-center justify-center"
          style={
            size
              ? ({
                  '--viewer-width': `min(${size.width * zoom}px, ${zoom * 100}cqw, ${(zoom * 100 * size.width) / size.height}cqh)`,
                } as CSSProperties)
              : undefined
          }
        >
          {children}
        </div>
      </section>
      {isOpen && size ? (
        <div className="flex shrink-0 items-center justify-center gap-2">
          <Button
            aria-label={t('memories.zoom_out')}
            className="min-h-11 min-w-11"
            isDisabled={zoom <= 1}
            onPress={() => setZoom((z) => Math.max(1, z - 0.5))}
            variant="secondary"
          >
            −
          </Button>
          <Button
            aria-label={t('memories.zoom_reset', { percent: zoom * 100 })}
            className="min-h-11 min-w-11"
            onPress={() => setZoom(1)}
            variant="secondary"
          >
            {zoom * 100}%
          </Button>
          <Button
            aria-label={t('memories.zoom_in')}
            className="min-h-11 min-w-11"
            isDisabled={zoom >= 3}
            onPress={() => setZoom((z) => Math.min(3, z + 0.5))}
            variant="secondary"
          >
            +
          </Button>
        </div>
      ) : null}
    </Modal.Body>
  )
}

function resolveBackHref(rawFilter: string | null | undefined): string {
  if (rawFilter === 'mine' || rawFilter === 'partner') {
    return `/memories?filter=${rawFilter}`
  }
  return '/memories'
}

function mediaRetryLabel(media: MemoryMediaKind, isRetrying: boolean): string {
  if (media === 'photo') {
    return isRetrying ? t('memories.image_retrying') : t('memories.image_retry')
  }
  return isRetrying ? t('common.loading') : t('common.retry')
}

function savedFormValues(
  memory: Pick<Memory, 'title' | 'caption' | 'memoryDate'>,
): MemoryFormValues {
  return {
    title: memory.title,
    caption: memory.caption ?? '',
    memoryDate: memory.memoryDate ?? '',
  }
}

function editValuesFromForm(values: MemoryFormValues): MemoryEditValues {
  return {
    title: values.title,
    caption: values.caption || null,
    memoryDate: values.memoryDate || null,
  }
}

function formValuesFromEdit(values: MemoryEditValues): MemoryFormValues {
  return {
    title: values.title,
    caption: values.caption ?? '',
    memoryDate: values.memoryDate ?? '',
  }
}

function editFieldLabel(field: MemoryEditField): string {
  if (field === 'title') return t('memories.title_label')
  if (field === 'caption') return t('memories.caption')
  return t('memories.memory_date')
}

function CopyMemoryText({ text }: { text: string }) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const writing = useRef(false)
  const [status, setStatus] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle')

  async function copy() {
    if (!buttonRef.current || writing.current) return
    writing.current = true
    setStatus('pending')
    try {
      await navigator.clipboard.writeText(text)
      if (buttonRef.current) setStatus('copied')
    } catch {
      if (buttonRef.current) setStatus('manual')
    } finally {
      writing.current = false
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <Button
        aria-busy={status === 'pending' || undefined}
        className="min-h-11"
        isPending={status === 'pending'}
        onPress={() => void copy()}
        ref={buttonRef}
        size="sm"
        variant="secondary"
      >
        <Icon name="Copy" size="sm" />
        {t('memories.copy_text')}
      </Button>
      {status === 'copied' ? (
        <span className="text-sm text-muted" role="status">
          {t('common.copied')}
        </span>
      ) : status === 'manual' ? (
        <label className="flex w-full min-w-0 flex-col gap-2 text-sm">
          <span role="alert">{t('memories.copy_text_manual')}</span>
          <textarea
            className="focus-ring w-full rounded-xl border border-field-border bg-field p-2 text-field-foreground"
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            rows={3}
            value={text}
          />
        </label>
      ) : null}
    </div>
  )
}

function MemoryVideo({
  url,
  posterUrl,
  onError,
}: {
  url: string
  posterUrl?: string | null
  onError: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const [rate, setRate] = useState(1)

  return (
    <>
      <video
        className="w-full rounded-3xl bg-black shadow-sm"
        controls
        onError={onError}
        onRateChange={(event) => setRate(event.currentTarget.playbackRate)}
        playsInline
        poster={posterUrl ?? undefined}
        preload="metadata"
        ref={video}
        src={url}
      />
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-1 text-sm text-muted">{t('memories.playback_speed')}</legend>
        {[0.75, 1, 1.5, 2].map((speed) => (
          <Button
            aria-pressed={rate === speed}
            className="min-h-11 min-w-11"
            key={speed}
            onPress={() => {
              if (video.current) video.current.playbackRate = speed
            }}
            size="sm"
            type="button"
            variant={rate === speed ? 'primary' : 'secondary'}
          >
            {speed}×
          </Button>
        ))}
      </fieldset>
    </>
  )
}

export function MemoryDetailView({
  memoryId,
  initialFilter,
}: {
  memoryId: string
  initialFilter?: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const { userId } = useCurrentUser()
  const relationship = useRelationship(userId)
  const memoryQuery = useMemory(memoryId)
  const browserOffline = useSyncExternalStore(
    subscribeToConnectivity,
    () => navigator.onLine === false,
    () => false,
  )
  const update = useUpdateMemory()
  const remove = useDeleteMemory()
  const editShortcutHintId = useId()
  const [editOpen, setEditOpen] = useState(false)
  const [editRevision, setEditRevision] = useState<MemoryEditRevision | null>(null)
  const [editOpening, setEditOpening] = useState<{
    scopeKey: string
    revision: MemoryEditRevision
  } | null>(null)
  const [editDivergences, setEditDivergences] = useState<MemoryEditDivergence[]>([])
  const [editRowMissing, setEditRowMissing] = useState(false)
  const [conflictReloadFailed, setConflictReloadFailed] = useState(false)
  const [conflictReloading, setConflictReloading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{ scopeKey: string } | null>(null)
  const activeDeleteRef = useRef<typeof deleteTarget>(null)
  const [fullImageOpen, setFullImageOpen] = useState(false)
  const [fullImageOpenCount, setFullImageOpenCount] = useState(0)
  const [mediaFailure, setMediaFailure] = useState<MemoryMediaLoadFailure | null>(null)
  const [mediaRetryVersion, setMediaRetryVersion] = useState(0)
  const retryMemoryMedia = useRetryMemoryMedia()
  const fullImageTriggerRef = useRef<HTMLButtonElement>(null)
  const shouldReduceMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  )
  const form = useForm<MemoryFormValues>({
    resolver: zodResolver(memoryFormSchema),
    defaultValues: emptyMemoryForm,
  })

  const backHref = resolveBackHref(searchParams.get('filter') ?? initialFilter)
  const memory = memoryQuery.data
  const waitingForConnection =
    memoryQuery.isEnabled && (browserOffline || memoryQuery.fetchStatus === 'paused')
  const confirmedMissing =
    memoryQuery.isEnabled &&
    !waitingForConnection &&
    memoryQuery.fetchStatus === 'idle' &&
    memoryQuery.isSuccess &&
    !memoryQuery.isPlaceholderData &&
    memory === null
  const isOwn = memory?.userId === userId
  const viewerScopeKey = `${userId}:${memoryId}`
  const canDelete = Boolean(userId && isOwn && memory?.id === memoryId)
  const deleteOpen = canDelete && deleteTarget?.scopeKey === viewerScopeKey
  const mediaState = memory
    ? withMediaLoadFailure(memory.media, mediaFailure, viewerScopeKey)
    : ({ kind: 'none' } as const)
  const retryMediaPending =
    retryMemoryMedia.isPending && retryMemoryMedia.variables?.memory.id === memory?.id
  const previousScopeKeyRef = useRef(viewerScopeKey)
  const retryRequestRef = useRef<MemoryMediaRetryRequest | null>(null)
  const currentViewerScopeKeyRef = useRef(viewerScopeKey)
  currentViewerScopeKeyRef.current = viewerScopeKey
  const currentMemoryRef = useRef<Memory | null>(memory ?? null)
  currentMemoryRef.current = memory ?? null
  const mountedRef = useRef(true)
  const editSessionRef = useRef(0)
  const editReloadAbortRef = useRef<AbortController | null>(null)

  useLayoutEffect(() => {
    if (deleteTarget && !deleteOpen) setDeleteTarget(null)
    activeDeleteRef.current = deleteOpen ? deleteTarget : null
    return () => {
      activeDeleteRef.current = null
    }
  }, [deleteOpen, deleteTarget])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      editReloadAbortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (previousScopeKeyRef.current === viewerScopeKey) return
    previousScopeKeyRef.current = viewerScopeKey
    editReloadAbortRef.current?.abort()
    editSessionRef.current += 1
    setEditOpen(false)
    setEditRevision(null)
    setEditOpening(null)
    setEditDivergences([])
    setEditRowMissing(false)
    setConflictReloadFailed(false)
    setFullImageOpen(false)
    setMediaFailure(null)
    setMediaRetryVersion(0)
  }, [viewerScopeKey])

  useEffect(() => {
    if (editOpen && confirmedMissing) setEditRowMissing(true)
  }, [editOpen, confirmedMissing])

  useEffect(() => {
    if (fullImageOpen && mediaState.kind !== 'ready') {
      setFullImageOpen(false)
    }
  }, [fullImageOpen, mediaState.kind])

  const partnerId = relationship.data?.partnerId ?? null
  const isPartner = Boolean(partnerId && memory?.userId === partnerId)
  const confirmedViewer = Boolean(
    userId &&
      memoryId === memory?.id &&
      memoryQuery.isEnabled &&
      memoryQuery.isSuccess &&
      !memoryQuery.isPlaceholderData &&
      (isOwn ||
        (isPartner &&
          relationship.isEnabled &&
          relationship.isSuccess &&
          !relationship.isPlaceholderData &&
          relationship.data?.userId === userId)),
  )
  const readingScope = confirmedViewer
    ? JSON.stringify([viewerScopeKey, memory?.userId, relationship.data?.id ?? null])
    : null
  const [readingTarget, setReadingTarget] = useState<string | null>(null)
  const reading = readingScope !== null && readingTarget === readingScope
  useLayoutEffect(() => {
    if (readingTarget !== null && readingTarget !== readingScope) setReadingTarget(null)
  }, [readingTarget, readingScope])

  if (!memory) {
    if (!waitingForConnection && memoryQuery.isFetching) return <StatePanel status="loading" />
    return (
      <>
        <StatePanel
          action={
            <Button
              className="min-h-11"
              onPress={() => router.push(backHref)}
              size="sm"
              variant="secondary"
            >
              <Icon name="ArrowLeft" size="sm" />
              {t('memories.back_to_list')}
            </Button>
          }
          description={
            waitingForConnection
              ? t('memories.offline_detail')
              : confirmedMissing
                ? t('memories.not_found_body')
                : t('errors.generic_body')
          }
          onRetry={
            memoryQuery.isEnabled && !waitingForConnection && !confirmedMissing
              ? () => void memoryQuery.refetch()
              : undefined
          }
          status="error"
          title={
            waitingForConnection
              ? t('nav.offline')
              : confirmedMissing
                ? t('memories.not_found_title')
                : undefined
          }
        />
        {confirmedMissing ? renderEditDialog() : null}
      </>
    )
  }

  const currentMemory = memory
  const dateLabel = formatDate(memory.memoryDate ?? memory.createdAt)
  const savedDateLabel = formatDate(memory.createdAt)
  const showBothDates = Boolean(
    dateLabel &&
      savedDateLabel &&
      dateLabel !== savedDateLabel &&
      eventDay.safeParse(memory.memoryDate).success &&
      savedInstant.safeParse(memory.createdAt).success,
  )
  const copyText = memory.caption ? `${memory.title}\n\n${memory.caption}` : memory.title
  const creatorName =
    currentMemory.creatorDisplayName ?? (isOwn ? t('common.you') : t('memories.creator_unknown'))
  const shareLabel = isOwn
    ? t('memories.owned_by_you')
    : isPartner
      ? t('memories.shared_by_partner')
      : t('memories.shared_by', { name: creatorName })

  function recordMediaLoadFailure(media: MemoryMediaKind, url: string) {
    setMediaFailure((current) =>
      current &&
      current.scopeKey === viewerScopeKey &&
      current.media === media &&
      current.url === url
        ? current
        : { scopeKey: viewerScopeKey, media, url },
    )
  }

  function clearMediaLoadFailure(media: MemoryMediaKind, url: string) {
    setMediaFailure((current) =>
      current &&
      current.scopeKey === viewerScopeKey &&
      current.media === media &&
      current.url === url
        ? null
        : current,
    )
  }

  function retryMedia(target: Memory) {
    const request = beginMediaRetry({
      attempt: retryRequestRef.current?.attempt ?? 0,
      viewerScopeKey,
      memory: target,
    })
    retryRequestRef.current = request
    const isLatestAttempt = () =>
      retryRequestRef.current?.attempt === request.attempt && mountedRef.current
    const getCurrentScopeKey = () => (mountedRef.current ? currentViewerScopeKeyRef.current : null)
    retryMemoryMedia.mutate(
      {
        memory: target,
        viewerId: userId,
        request,
        isLatestAttempt,
        getCurrentScopeKey,
      },
      {
        onSuccess: (refreshed) => {
          if (
            !acceptMediaRetry({
              request,
              isLatestAttempt: isLatestAttempt(),
              currentScopeKey: getCurrentScopeKey(),
              currentMemory: currentMemoryRef.current,
              refreshed,
            })
          ) {
            return
          }
          setMediaFailure(null)
          setMediaRetryVersion((version) => version + 1)
        },
      },
    )
  }

  function openEditModal() {
    if (conflictReloading || !memory) return
    editSessionRef.current += 1
    update.reset()
    setConflictReloadFailed(false)
    setEditDivergences([])
    setEditRowMissing(false)
    const revision = revisionFromMemory(memory)
    setEditOpening({ scopeKey: viewerScopeKey, revision })
    form.reset(savedFormValues(revision))
    setEditRevision(revision)
    setEditOpen(true)
  }

  function handleEditOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      if (update.isPending || conflictReloading) return
      editSessionRef.current += 1
      setEditOpen(false)
      setEditRevision(null)
      setEditOpening(null)
      setEditDivergences([])
      setEditRowMissing(false)
      setConflictReloadFailed(false)
      update.reset()
      if (memory) form.reset(savedFormValues(memory))
      return
    }
    openEditModal()
  }

  function closeEditAfterSave() {
    editSessionRef.current += 1
    setEditOpen(false)
    setEditRevision(null)
    setEditOpening(null)
    setEditDivergences([])
    setEditRowMissing(false)
    setConflictReloadFailed(false)
    update.reset()
  }

  async function reloadEditAfterConflict() {
    if (update.isPending || conflictReloading || !editRevision || editRowMissing) return
    const session = editSessionRef.current
    const scopeKey = viewerScopeKey
    const controller = new AbortController()
    const stillCurrent = () =>
      isCurrentMemoryReload({
        mounted: mountedRef.current,
        session,
        currentSession: editSessionRef.current,
        scopeKey,
        currentScopeKey: currentViewerScopeKeyRef.current,
      })

    editReloadAbortRef.current?.abort()
    editReloadAbortRef.current = controller
    setConflictReloading(true)

    try {
      let latest: Memory | null
      try {
        latest = await getAccessibleMemory(memoryId, {
          viewerId: userId,
          signal: controller.signal,
        })
      } catch {
        if (!controller.signal.aborted && stillCurrent()) setConflictReloadFailed(true)
        return
      }

      if (controller.signal.aborted || !stillCurrent()) return

      queryClient.setQueryData(memoryKeys.detail(userId, memoryId), latest)

      const rebase = rebaseMemoryEdit({
        base: editRevision,
        local: editValuesFromForm(form.getValues()),
        remote: latest ? revisionFromMemory(latest) : null,
      })

      setConflictReloadFailed(false)
      update.reset()

      if (rebase.kind === 'deleted') {
        setEditRowMissing(true)
        setEditDivergences([])
        return
      }

      setEditRowMissing(false)
      form.reset(formValuesFromEdit(rebase.values))
      if (latest) setEditRevision(revisionFromMemory(latest))
      setEditDivergences(rebase.divergent)
    } finally {
      if (editReloadAbortRef.current === controller) editReloadAbortRef.current = null
      setConflictReloading(false)
    }
  }

  function resolveEditDivergence(field: MemoryEditField, choice: 'local' | 'remote') {
    const divergence = editDivergences.find((item) => item.field === field)
    if (!divergence) return
    if (choice === 'remote') {
      form.setValue(field, divergence.remote, { shouldDirty: true })
    }
    setEditDivergences((current) => current.filter((item) => item.field !== field))
  }

  function openDeleteModal() {
    if (!canDelete || currentViewerScopeKeyRef.current !== viewerScopeKey) return
    remove.reset()
    setDeleteTarget({ scopeKey: viewerScopeKey })
  }

  function handleDeleteOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      if (remove.isPending) return
      activeDeleteRef.current = null
      setDeleteTarget(null)
      remove.reset()
      return
    }
    openDeleteModal()
  }

  function handleFullImageOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setFullImageOpenCount((count) => count + 1)
    }
    setFullImageOpen(nextOpen)
    if (!nextOpen) {
      requestAnimationFrame(() => {
        fullImageTriggerRef.current?.focus()
      })
    }
  }

  function renderEditDialog() {
    const rowMissing = editRowMissing || !memory
    const divergencePending = editDivergences.length > 0
    const editLocked = update.isPending || conflictReloading || divergencePending
    const fieldsDisabled = editLocked && !rowMissing
    const editSession = editSessionRef.current
    const showConflict = update.isError && isMemoryUpdateConflict(update.error)
    const isCurrentEditor = () =>
      editOpen &&
      canDelete &&
      mountedRef.current &&
      editSessionRef.current === editSession &&
      editOpening?.scopeKey === currentViewerScopeKeyRef.current &&
      currentMemoryRef.current?.userId === userId &&
      currentMemoryRef.current?.id === memoryId

    return (
      <Modal.Backdrop
        isOpen={editOpen && editOpening?.scopeKey === viewerScopeKey}
        onOpenChange={handleEditOpenChange}
      >
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-lg">
            <Modal.CloseTrigger aria-label={t('memories.edit_close')} className="size-11">
              <Icon name="X" size="md" />
            </Modal.CloseTrigger>
            <Modal.Header>
              <Modal.Heading>{t('memories.edit_title')}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <form
                aria-keyshortcuts="Control+Enter Meta+Enter"
                className="flex flex-col gap-4"
                onKeyDown={(event) => {
                  const field = event.target
                  if (
                    event.defaultPrevented ||
                    event.key !== 'Enter' ||
                    event.ctrlKey === event.metaKey ||
                    event.altKey ||
                    event.shiftKey ||
                    event.repeat ||
                    event.nativeEvent.isComposing ||
                    event.nativeEvent.keyCode === 229 ||
                    !(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) ||
                    field.form !== event.currentTarget ||
                    field.disabled ||
                    field.readOnly ||
                    editLocked ||
                    rowMissing ||
                    showConflict ||
                    !editRevision ||
                    !isCurrentEditor()
                  ) {
                    return
                  }
                  event.preventDefault()
                  event.currentTarget.requestSubmit()
                }}
                onSubmit={form.handleSubmit((values) => {
                  if (
                    !isCurrentEditor() ||
                    update.isPending ||
                    conflictReloading ||
                    rowMissing ||
                    divergencePending ||
                    !editRevision
                  ) {
                    return
                  }
                  const plan = buildMemoryUpdatePlan(values, editRevision)
                  if (plan.kind === 'unchanged') {
                    closeEditAfterSave()
                    return
                  }
                  const payload: MemoryUpdateInput = {
                    title: values.title,
                    caption: values.caption || null,
                    memoryDate: values.memoryDate || null,
                    expectedRevision: editRevision,
                  }
                  update.mutate({ memoryId, values: payload }, { onSuccess: closeEditAfterSave })
                })}
              >
                <ControlledField
                  control={form.control}
                  isDisabled={fieldsDisabled}
                  isReadOnly={rowMissing}
                  isRequired
                  label={t('memories.title_label')}
                  name="title"
                />
                <ControlledField
                  control={form.control}
                  isDisabled={fieldsDisabled}
                  isReadOnly={rowMissing}
                  label={t('memories.caption')}
                  multiline
                  name="caption"
                  placeholder={t('memories.caption_placeholder')}
                />
                <ControlledField
                  control={form.control}
                  isDisabled={fieldsDisabled}
                  isReadOnly={rowMissing}
                  label={t('memories.memory_date')}
                  name="memoryDate"
                  type="date"
                />
                {rowMissing ? (
                  <Alert role="alert" status="danger">
                    <Alert.Indicator>
                      <Icon name="CircleAlert" size="sm" />
                    </Alert.Indicator>
                    <Alert.Content>
                      <Alert.Title>Kỷ niệm không còn tồn tại</Alert.Title>
                      <Alert.Description>
                        Kỷ niệm này đã bị xoá nên mình không thể lưu. Nội dung bạn nhập vẫn được giữ
                        lại để bạn chọn và sao chép.
                      </Alert.Description>
                    </Alert.Content>
                  </Alert>
                ) : divergencePending ? (
                  <Alert role="alert" status="warning">
                    <Alert.Indicator>
                      <Icon name="CircleAlert" size="sm" />
                    </Alert.Indicator>
                    <Alert.Content>
                      <Alert.Title>Có trường bị thay đổi ở cả hai nơi</Alert.Title>
                      <Alert.Description>
                        Bản mới nhất cũng đổi những trường dưới đây. Chọn giữ bản nào cho từng
                        trường trước khi lưu.
                      </Alert.Description>
                      <ul className="mt-3 flex flex-col gap-3">
                        {editDivergences.map((divergence) => (
                          <li className="flex min-w-0 flex-col gap-2" key={divergence.field}>
                            <span className="text-sm font-medium text-foreground">
                              {editFieldLabel(divergence.field)}
                            </span>
                            <span className="text-xs text-muted">
                              Bản của bạn:{' '}
                              <span className="break-words whitespace-pre-wrap text-foreground">
                                {divergence.local || '(trống)'}
                              </span>
                            </span>
                            <span className="text-xs text-muted">
                              Bản mới nhất:{' '}
                              <span className="break-words whitespace-pre-wrap text-foreground">
                                {divergence.remote || '(trống)'}
                              </span>
                            </span>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                aria-label={`${editFieldLabel(divergence.field)}: giữ bản của tôi`}
                                className="min-h-11"
                                onPress={() => resolveEditDivergence(divergence.field, 'local')}
                                size="sm"
                                variant="secondary"
                              >
                                Giữ bản của tôi
                              </Button>
                              <Button
                                aria-label={`${editFieldLabel(divergence.field)}: dùng bản mới nhất`}
                                className="min-h-11"
                                onPress={() => resolveEditDivergence(divergence.field, 'remote')}
                                size="sm"
                                variant="secondary"
                              >
                                Dùng bản mới nhất
                              </Button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </Alert.Content>
                  </Alert>
                ) : showConflict ? (
                  <Alert role="alert" status="warning">
                    <Alert.Indicator>
                      <Icon name="CircleAlert" size="sm" />
                    </Alert.Indicator>
                    <Alert.Content>
                      <Alert.Title>Kỷ niệm đã thay đổi ở nơi khác</Alert.Title>
                      <Alert.Description>
                        Mình chưa lưu để tránh ghi đè thay đổi mới hơn. Nội dung bạn nhập vẫn được
                        giữ nguyên. Tải lại bản mới nhất sẽ giữ phần bạn đã sửa và cập nhật phần còn
                        lại.
                        {conflictReloadFailed
                          ? ' Không tải lại được lúc này, bạn thử lại giúp mình nhé.'
                          : ''}
                      </Alert.Description>
                      <Button
                        aria-busy={conflictReloading || undefined}
                        className="mt-2 min-h-11 w-fit"
                        isDisabled={update.isPending || conflictReloading}
                        isPending={conflictReloading}
                        onPress={() => void reloadEditAfterConflict()}
                        size="sm"
                        variant="secondary"
                      >
                        {conflictReloading ? (
                          <Spinner color="current" size="sm" />
                        ) : (
                          <Icon name="RefreshCw" size="sm" />
                        )}
                        Tải lại bản mới nhất
                      </Button>
                    </Alert.Content>
                  </Alert>
                ) : update.isError ? (
                  <Alert role="alert" status="danger">
                    <Alert.Indicator>
                      <Icon name="CircleAlert" size="sm" />
                    </Alert.Indicator>
                    <Alert.Content>
                      <Alert.Title>{t('common.error_title')}</Alert.Title>
                    </Alert.Content>
                  </Alert>
                ) : null}
                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <Button
                    className="min-h-11"
                    isDisabled={editLocked || rowMissing || showConflict || !canDelete}
                    onPress={() => {
                      if (
                        !editOpening ||
                        editLocked ||
                        rowMissing ||
                        showConflict ||
                        !canDelete ||
                        !mountedRef.current ||
                        editSessionRef.current !== editSession ||
                        currentViewerScopeKeyRef.current !== editOpening.scopeKey ||
                        currentMemoryRef.current?.userId !== userId ||
                        currentMemoryRef.current?.id !== memoryId
                      ) {
                        return
                      }
                      form.reset(savedFormValues(editOpening.revision))
                      setEditRevision(editOpening.revision)
                    }}
                    type="button"
                    variant="tertiary"
                  >
                    {t('memories.restore_edit')}
                  </Button>
                  <Button
                    className="min-h-11"
                    isDisabled={update.isPending || conflictReloading}
                    onPress={() => handleEditOpenChange(false)}
                    variant="secondary"
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button
                    aria-busy={editLocked || undefined}
                    aria-describedby={editShortcutHintId}
                    className="min-h-11"
                    isDisabled={editLocked || rowMissing}
                    isPending={update.isPending}
                    type="submit"
                  >
                    {update.isPending ? <Spinner color="current" size="sm" /> : null}
                    {update.isPending ? t('common.saving') : t('common.save')}
                  </Button>
                  <kbd
                    className="hidden self-center text-xs text-muted md:inline"
                    id={editShortcutHintId}
                  >
                    Ctrl+Enter / ⌘+Enter
                  </kbd>
                </div>
              </form>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    )
  }

  return (
    <div className="group/reader flex flex-col gap-6" data-reading={reading || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav
          aria-label={t('nav.current_section')}
          className="min-w-0 text-sm font-medium group-data-reading/reader:hidden"
        >
          <ol className="flex items-center gap-2">
            <li>
              <Link
                className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-link hover:underline"
                href={backHref}
              >
                <Icon name="ArrowLeft" size="sm" />
                {t('memories.title')}
              </Link>
            </li>
            <li className="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" className="text-muted">
                /
              </span>
              <span aria-current="page" className="text-foreground">
                {t('memories.detail_title')}
              </span>
            </li>
          </ol>
        </nav>
        <div className="flex flex-wrap gap-2">
          {readingScope !== null ? (
            <Button
              aria-pressed={reading}
              className="min-h-11"
              onPress={() => setReadingTarget(reading ? null : readingScope)}
              size="sm"
              variant="secondary"
            >
              {reading ? t('memories.leave_reading_mode') : t('memories.reading_mode')}
            </Button>
          ) : null}
          {isOwn && !reading ? (
            <>
              <Button className="min-h-11" onPress={openEditModal} size="sm" variant="secondary">
                <Icon name="Pencil" size="sm" />
                {t('common.edit')}
              </Button>
              <Button
                className="min-h-11"
                onPress={openDeleteModal}
                size="sm"
                variant="danger-soft"
              >
                <Icon name="Trash2" size="sm" />
                {t('common.delete')}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div
        className={
          reading
            ? 'mx-auto grid w-full max-w-3xl gap-4'
            : 'grid gap-6 lg:grid-cols-[1.15fr_0.85fr]'
        }
      >
        <div
          className={
            reading && mediaState.kind === 'none' ? 'hidden' : 'flex min-w-0 flex-col gap-3'
          }
        >
          {mediaState.kind === 'ready' && mediaState.media === 'video' ? (
            <MemoryVideo
              key={`${viewerScopeKey}:${mediaState.url}:${mediaRetryVersion}`}
              onError={() => recordMediaLoadFailure('video', mediaState.url)}
              posterUrl={mediaState.posterUrl}
              url={mediaState.url}
            />
          ) : mediaState.kind === 'ready' ? (
            <div className="flex flex-col gap-3">
              <div className="overflow-hidden rounded-3xl bg-surface-secondary shadow-sm">
                <MemoryImage
                  alt={memory.title}
                  className="max-h-[30rem] w-full object-contain"
                  key={`${mediaState.url}:${mediaRetryVersion}`}
                  onLoadStatusChange={(failed) => {
                    if (failed) {
                      recordMediaLoadFailure('photo', mediaState.url)
                    } else {
                      clearMediaLoadFailure('photo', mediaState.url)
                    }
                  }}
                  placeholderClassName="aspect-4/3 w-full"
                  placeholderLabel={t('memories.image_locked')}
                  src={mediaState.url}
                />
              </div>
              <div className="flex justify-end">
                <Button
                  className="min-h-11"
                  onPress={() => handleFullImageOpenChange(true)}
                  ref={fullImageTriggerRef}
                  size="sm"
                  variant="secondary"
                >
                  <Icon name="Image" size="sm" />
                  {t('memories.view_full_image')}
                </Button>
              </div>
            </div>
          ) : mediaState.kind === 'sign_failed' || mediaState.kind === 'load_failed' ? (
            <Alert role="alert" status="danger">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>
                  {mediaState.media === 'photo'
                    ? t('memories.image_locked')
                    : t('common.error_title')}
                </Alert.Title>
                <Alert.Description>{t('errors.generic_body')}</Alert.Description>
                <Button
                  aria-busy={retryMediaPending || undefined}
                  className="mt-2 min-h-11 w-fit"
                  isPending={retryMediaPending}
                  onPress={() => retryMedia(currentMemory)}
                  size="sm"
                  variant="secondary"
                >
                  {retryMediaPending ? (
                    <Spinner color="current" size="sm" />
                  ) : (
                    <Icon name="RefreshCw" size="sm" />
                  )}
                  {mediaRetryLabel(mediaState.media, retryMediaPending)}
                </Button>
              </Alert.Content>
            </Alert>
          ) : (
            <div className="overflow-hidden rounded-3xl bg-surface-secondary shadow-sm">
              <MemoryImage
                alt={memory.title}
                className="max-h-[30rem] w-full object-contain"
                placeholderClassName="aspect-4/3 w-full"
                placeholderLabel={t('memories.no_image_placeholder')}
                src={null}
              />
            </div>
          )}
        </div>

        <div className="card-soft flex min-w-0 flex-col gap-5 p-5 sm:p-6">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]">
              {memory.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted group-data-reading/reader:hidden">
              <span className="inline-flex items-center gap-1">
                <Icon name="Calendar" size="sm" />
                <span>
                  {showBothDates ? `${t('memories.memory_date')}: ` : ''}
                  {dateLabel}
                </span>
              </span>
              {showBothDates ? (
                <span>
                  {t('memories.status_saved')}: {savedDateLabel}
                </span>
              ) : null}
              <span aria-hidden="true">·</span>
              <span>{t('memories.updated_at', { date: formatDateTime(memory.updatedAt) })}</span>
            </div>
            <span className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-full bg-accent-soft/70 px-3 py-1 text-xs font-medium text-accent-soft-foreground group-data-reading/reader:hidden">
              <Icon name={isOwn ? 'User' : 'Heart'} size="sm" />
              <span className="truncate">{shareLabel}</span>
            </span>
            <p className="text-xs text-muted group-data-reading/reader:hidden">
              {t('memories.visibility_note')}
            </p>
          </div>

          {memory.caption ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground [overflow-wrap:anywhere] group-data-reading/reader:text-base">
              {memory.caption}
            </p>
          ) : null}

          {confirmedViewer && !reading && copyText ? (
            <CopyMemoryText key={JSON.stringify([viewerScopeKey, copyText])} text={copyText} />
          ) : null}

          <div className="mt-auto flex min-w-0 items-center gap-3 border-t border-border pt-4 group-data-reading/reader:hidden">
            <Avatar className="size-9 shrink-0">
              {memory.creatorAvatarUrl ? (
                <Avatar.Image alt={creatorName} src={memory.creatorAvatarUrl} />
              ) : null}
              <Avatar.Fallback className="text-xs">
                {initials(memory.creatorDisplayName, creatorName)}
              </Avatar.Fallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <span className="text-xs text-muted">{t('memories.created_by')}</span>
              <span className="truncate text-sm font-medium text-foreground">{creatorName}</span>
            </div>
          </div>

          {!isOwn && !reading ? (
            <Alert role="status" status="default">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{t('memories.read_only_partner')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
        </div>
      </div>

      <Modal.Backdrop
        isOpen={fullImageOpen}
        onOpenChange={handleFullImageOpenChange}
        variant="blur"
      >
        <Modal.Container placement="center" size="full">
          <Modal.Dialog className="flex h-dvh max-h-dvh w-full max-w-none flex-col gap-3 rounded-none bg-overlay/95 p-3 sm:p-6">
            <Modal.Header className="flex shrink-0 flex-row items-center justify-between gap-3 p-0">
              <Modal.Heading className="min-w-0 truncate text-base font-semibold text-foreground">
                {t('memories.full_image_title', { title: currentMemory.title })}
              </Modal.Heading>
              <Button
                className="min-h-11 min-w-11 shrink-0"
                onPress={() => handleFullImageOpenChange(false)}
                variant="secondary"
              >
                <Icon name="X" size="md" />
                <span>{t('memories.close_full_image')}</span>
              </Button>
            </Modal.Header>
            <ViewerImageBody
              className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden p-0"
              key={JSON.stringify([
                viewerScopeKey,
                fullImageOpenCount,
                mediaState.kind === 'ready' && mediaState.media === 'photo' ? mediaState.url : null,
              ])}
              isOpen={fullImageOpen}
              openCount={fullImageOpenCount}
              shouldReduceMotion={shouldReduceMotion}
            >
              <MemoryImage
                alt={currentMemory.title}
                className="block h-auto w-[var(--viewer-width,auto)] max-w-none rounded-xl object-contain"
                isRetrying={retryMediaPending}
                onRetry={() => retryMedia(currentMemory)}
                placeholderClassName="w-[min(100cqw,28rem)] rounded-2xl border border-border [&_button]:min-h-11"
                placeholderLabel={t('memories.image_locked')}
                src={
                  mediaState.kind === 'ready' && mediaState.media === 'photo'
                    ? mediaState.url
                    : null
                }
              />
            </ViewerImageBody>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      {renderEditDialog()}

      <Modal.Backdrop isOpen={deleteOpen} onOpenChange={handleDeleteOpenChange}>
        <Modal.Container>
          <Modal.Dialog aria-describedby="delete-memory-description" className="sm:max-w-md">
            <Modal.CloseTrigger aria-label={t('memories.delete_close')} className="size-11">
              <Icon name="X" size="md" />
            </Modal.CloseTrigger>
            <Modal.Header>
              <Modal.Heading>{t('memories.delete_title')}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <div className="space-y-2" id="delete-memory-description">
                <p className="text-base font-semibold text-foreground [overflow-wrap:anywhere]">
                  <bdi>{memory.title?.trim() || t('memories.owned_by_you')}</bdi>
                </p>
                {dateLabel ? <p className="text-sm text-muted">{dateLabel}</p> : null}
                <p className="text-sm text-muted">{t('memories.delete_body')}</p>
              </div>
              {remove.isError ? (
                <Alert role="alert" status="danger">
                  <Alert.Indicator>
                    <Icon name="CircleAlert" size="sm" />
                  </Alert.Indicator>
                  <Alert.Content>
                    <Alert.Title>{t('common.error_title')}</Alert.Title>
                    <Alert.Description>{toAppError(remove.error).message}</Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
            </Modal.Body>
            <Modal.Footer>
              <Button
                className="min-h-11"
                isDisabled={remove.isPending}
                slot="close"
                variant="secondary"
              >
                {t('common.cancel')}
              </Button>
              <Button
                aria-busy={remove.isPending || undefined}
                className="min-h-11"
                isPending={remove.isPending}
                onPress={() => {
                  if (!deleteTarget || deleteTarget !== activeDeleteRef.current || remove.isPending)
                    return
                  remove.mutate(memoryId, {
                    onSuccess: () => {
                      if (activeDeleteRef.current === deleteTarget) router.push(backHref)
                    },
                  })
                }}
                variant="danger"
              >
                {remove.isPending ? (
                  <Spinner color="current" size="sm" />
                ) : (
                  <Icon name="Trash2" size="sm" />
                )}
                {t('memories.delete_confirm')}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  )
}
