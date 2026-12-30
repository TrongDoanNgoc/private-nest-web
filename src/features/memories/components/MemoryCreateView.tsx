'use client'

import { Alert, Button, Modal, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import { animate } from 'motion/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useForm, Watch } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { Icon } from '@/components/ui/Icon'
import { PageHeader } from '@/components/ui/PageHeader'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useProfile } from '@/features/auth/hooks/useProfile'
import {
  journalAlertMessage,
  memoryCreateUILabels,
  resolveCreateMemoryFormActions,
} from '@/features/memories/hooks/memoryCreate.logic'
import {
  type PhotoDraft,
  type PhotoSaveStatus,
  useCreateMemory,
} from '@/features/memories/hooks/useCreateMemory'
import {
  emptyMemoryForm,
  type MemoryFormValues,
  memoryFormSchema,
} from '@/features/memories/schema'
import { countOwnMemories } from '@/features/memories/services/memory.service'
import {
  getPhotoSelectionIssue,
  prepareStaticImage,
} from '@/features/memories/services/memoryPhoto.service'
import { createSelectionGate, resolveFirstMemoryFlag } from '@/features/memories/utils/writeGuards'
import { todayIsoDate } from '@/lib/format'
import { t } from '@/lib/i18n'

const PREVIEW_IMAGE_TRANSITION = {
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

function PreviewImage({
  alt,
  className,
  shouldAnimate,
  shouldReduceMotion,
  src,
}: {
  alt: string
  className: string
  shouldAnimate: boolean
  shouldReduceMotion: boolean
  src: string
}) {
  const imageRef = useRef<HTMLImageElement>(null)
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

    if (!shouldAnimate || shouldReduceMotionRef.current) return
    const image = imageRef.current
    if (!image) return

    const targetImage = image
    let controls: ReturnType<typeof animate> | null = animate(
      targetImage,
      { opacity: [0, 1], scale: [0.98, 1] },
      PREVIEW_IMAGE_TRANSITION,
    )
    const runningControls = controls

    function settleImmediately() {
      if (controls) {
        controls.complete()
        controls.stop()
        controls = null
      }
      targetImage.style.opacity = ''
      targetImage.style.transform = ''
    }

    pendingCleanupRef.current = settleImmediately

    void runningControls.then(() => {
      if (controls !== runningControls) return
      controls = null
      if (pendingCleanupRef.current === settleImmediately) {
        pendingCleanupRef.current = null
      }
    })

    return () => {
      settleImmediately()
      if (pendingCleanupRef.current === settleImmediately) {
        pendingCleanupRef.current = null
      }
    }
  }, [shouldAnimate])

  return <img alt={alt} className={className} ref={imageRef} src={src} />
}

function DraftPreviewAction({ alt, src }: { alt: string; src: string }) {
  return (
    <Modal>
      <Button className="min-h-11" size="sm" type="button" variant="secondary">
        <Icon name="Image" size="sm" />
        {t('memories.view_full_image')}
      </Button>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="full">
          <Modal.Dialog className="flex h-dvh max-h-dvh flex-col gap-3 bg-overlay p-3 sm:p-6">
            <Modal.Header className="flex shrink-0 flex-row items-center justify-between gap-3 p-0">
              <Modal.Heading className="min-w-0 truncate text-base font-semibold text-foreground">
                {t('memories.selected_photo')}
              </Modal.Heading>
              <Button className="min-h-11 shrink-0" slot="close" type="button" variant="secondary">
                {t('memories.close_full_image')}
              </Button>
            </Modal.Header>
            <Modal.Body className="min-h-0 flex-1 overflow-hidden p-0">
              <img alt={alt} className="block h-full w-full object-contain" src={src} />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}

const STATUS_LABEL: Record<PhotoSaveStatus, string> = {
  idle: t('memories.status_pending'),
  uploading: t('memories.status_uploading'),
  uploaded: t('memories.status_uploaded'),
  saving: t('memories.status_saving'),
  saved: t('memories.status_saved'),
  error: t('memories.status_error'),
}

function isHeicLike(file: File): boolean {
  return file.type === 'image/heic' || file.type === 'image/heif'
}

function selectionError(file: File, error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  if (message === 'image_too_large_after_conversion') {
    return t('memories.image_too_large_after_conversion')
  }
  if (message === 'image_too_large_to_process') {
    return memoryCreateUILabels.imageTooLargeToProcess
  }
  if (isHeicLike(file)) return t('memories.heic_decode_failed')
  return t('memories.image_decode_failed')
}

function captionHint(caption: string) {
  const limit = memoryFormSchema.shape.caption.maxLength
  if (limit === null) return undefined
  const remaining = limit - caption.length
  return remaining < 0
    ? t('memories.caption_over', { count: -remaining })
    : t('memories.caption_remaining', { count: remaining })
}

function resolveSubmitLabel(draft: PhotoDraft | null, isRunning: boolean): string {
  if (isRunning) {
    if (draft?.status === 'uploading') return t('memories.status_uploading')
    if (draft?.status === 'uploaded') return t('memories.status_uploaded')
    if (draft?.status === 'saving') return t('memories.status_saving')
    return t('memories.saving_memory')
  }
  if (draft?.outcomeUnknown) return t('memories.retry_save')
  if (draft?.status === 'error') {
    return draft.stage === 'upload' ? t('memories.retry_failed') : t('memories.retry_save')
  }
  return t('memories.save_memory')
}

export function MemoryCreateView() {
  const router = useRouter()
  const { userId, email } = useCurrentUser()
  const profile = useProfile(userId)
  const emailName = email ? email.split('@')[0] : null
  const create = useCreateMemory(userId, {
    fullName: profile.data?.fullName ?? emailName,
    avatarUrl: profile.data?.avatarUrl ?? null,
  })
  const inputRef = useRef<HTMLInputElement>(null)
  const captureInputRef = useRef<HTMLInputElement>(null)
  const previousUserIdRef = useRef(userId)
  const selectionGate = useRef(createSelectionGate()).current
  const [dragActive, setDragActive] = useState(false)
  const [formError, setFormError] = useState('')
  const [dropNotice, setDropNotice] = useState('')
  const [isSelecting, setIsSelecting] = useState(false)
  const [acceptedPreviewCount, setAcceptedPreviewCount] = useState(0)
  const browserOffline = useSyncExternalStore(
    subscribeToConnectivity,
    () => navigator.onLine === false,
    () => false,
  )
  const shouldReduceMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  )
  const form = useForm<MemoryFormValues>({
    resolver: zodResolver(memoryFormSchema),
    defaultValues: { ...emptyMemoryForm, memoryDate: todayIsoDate() },
  })

  useLayoutEffect(
    () => () => {
      selectionGate.begin()
    },
    [selectionGate],
  )

  useLayoutEffect(() => {
    if (previousUserIdRef.current === userId) return
    previousUserIdRef.current = userId
    selectionGate.begin()
    setIsSelecting(false)
    setAcceptedPreviewCount(0)
    setFormError('')
    setDropNotice('')
    form.reset({ ...emptyMemoryForm, memoryDate: todayIsoDate() })
  }, [userId, form, selectionGate])

  useEffect(() => {
    if (!create.pendingDraft) return
    form.reset({
      title: create.pendingDraft.title,
      caption: create.pendingDraft.caption,
      memoryDate: create.pendingDraft.memoryDate,
    })
  }, [create.pendingDraft, form])

  async function submit(values: MemoryFormValues) {
    if (navigator.onLine === false) return
    if (!create.draft) {
      setFormError(t('memories.no_photo_selected'))
      return
    }
    if (
      create.saved ||
      create.isRunning ||
      create.isReconciling ||
      create.isClearing ||
      isSelecting
    ) {
      return
    }
    setFormError('')
    await create.save(values, {
      resolveIsFirstMemory: () =>
        countOwnMemories(userId)
          .then((count) => resolveFirstMemoryFlag(count))
          .catch(() => {
            return null
          }),
    })
  }

  async function selectFirstFile(files: FileList | File[] | null) {
    if (!files || files.length === 0) return
    const expectedActivity = create.beginPhotoSelection()
    if (expectedActivity === null) {
      setDropNotice(
        create.journalReady ? t('memories.save_in_progress') : memoryCreateUILabels.journalNotReady,
      )
      return
    }

    const token = selectionGate.begin()
    setIsSelecting(true)
    if (files.length > 1) {
      setDropNotice(t('memories.single_photo_notice'))
    } else {
      setDropNotice('')
    }

    const file = files[0]
    const issue = getPhotoSelectionIssue(file)
    if (issue) {
      if (selectionGate.isCurrent(token)) {
        setDropNotice(t(`memories.${issue}`))
        setIsSelecting(false)
      }
      return
    }

    let prepared: File
    try {
      prepared = await prepareStaticImage(file)
    } catch (error) {
      if (selectionGate.isCurrent(token)) {
        setDropNotice(selectionError(file, error))
        setIsSelecting(false)
      }
      return
    }

    if (!selectionGate.isCurrent(token)) return

    const applied = create.selectFile(prepared, { prepared: true, expectedActivity })
    if (!applied) {
      setDropNotice(
        create.journalReady ? t('memories.save_in_progress') : memoryCreateUILabels.journalNotReady,
      )
    } else {
      setAcceptedPreviewCount((count) => count + 1)
      setFormError('')
    }
    if (selectionGate.isCurrent(token)) setIsSelecting(false)
  }

  function clearSelected() {
    selectionGate.begin()
    setIsSelecting(false)
    void create.clearDraft().then((cleared) => {
      if (!cleared) setDropNotice(t('memories.save_in_progress'))
    })
  }

  function startAnother() {
    selectionGate.begin()
    setIsSelecting(false)
    setFormError('')
    setDropNotice('')
    void create.clearDraft().then((cleared) => {
      if (cleared) {
        form.reset({ ...emptyMemoryForm, memoryDate: todayIsoDate() })
      } else {
        setDropNotice(t('memories.save_in_progress'))
      }
    })
  }

  const draft = create.draft
  const hasAcceptedPreview = acceptedPreviewCount > 0
  const formActions = resolveCreateMemoryFormActions({
    hasDraft: Boolean(draft),
    hasFile: Boolean(draft?.file),
    hasUploadedPath: Boolean(draft?.path),
    hasRecoverySnapshot: create.hasRecoverySnapshot,
    hasPendingJournal: Boolean(create.pendingDraft),
    isRunning: create.isRunning,
    isReconciling: create.isReconciling,
    isCheckingStatus: create.isCheckingStatus,
    saved: create.saved,
    isSelecting,
    isSubmitting: form.formState.isSubmitting,
    outcomeUnknown: Boolean(draft?.outcomeUnknown),
    status: draft?.status ?? null,
    rowWriteAttempted: Boolean(draft?.rowWriteAttempted),
    journalStage: draft?.journalStage ?? null,
    lookupFailedWithStoredPath: Boolean(draft?.lookupFailedWithStoredPath),
    cleanupFailed: create.cleanupFailed,
    needsStatusCheck: Boolean(draft?.needsStatusCheck),
    journalReadFailed: create.journalReadFailed,
    journalMountIssue: create.journalMountIssue,
    isClearing: create.isClearing,
  })
  const pickerDisabled =
    create.isRunning || create.isClearing || create.saved || !create.canReplace || isSelecting
  const dateShortcutsDisabled =
    pickerDisabled ||
    create.hasRecoverySnapshot ||
    Boolean(create.pendingDraft) ||
    form.formState.isSubmitting
  const needsLocalPhoto =
    create.pendingDraft?.userId === userId &&
    create.pendingDraft.path === null &&
    draft?.memoryId === create.pendingDraft.memoryId &&
    !draft.file &&
    !draft.path &&
    !create.saved &&
    create.canReplace
  const canSave = formActions.canSave
  const canCheckSaveStatus = formActions.canCheckSaveStatus || create.isCheckingStatus
  const isRetryState =
    formActions.primarySaveKind !== 'save' && formActions.primarySaveKind !== 'busy'
  const submitLabel = resolveSubmitLabel(draft, create.isRunning)
  const photoStatusText = create.isReconciling
    ? t('memories.reconciling_status')
    : draft
      ? STATUS_LABEL[draft.status]
      : t('memories.no_photo_selected')

  function setQuickDate(offset: 0 | -1) {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    form.setValue('memoryDate', todayIsoDate(date), { shouldDirty: true, shouldValidate: true })
  }

  function onPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    if (!pickerDisabled) void selectFirstFile(event.currentTarget.files)
    event.currentTarget.value = ''
  }

  function onPickerPaste(event: ClipboardEvent<HTMLFieldSetElement>) {
    const area = event.currentTarget
    const target = event.target
    if (
      pickerDisabled ||
      target !== area.ownerDocument.activeElement ||
      (target !== area &&
        !(target instanceof HTMLButtonElement && target.hasAttribute('data-photo-picker')))
    )
      return
    const images = Array.from(event.clipboardData.files).filter((file) =>
      file.type.startsWith('image/'),
    )
    if (!images.length) return
    event.preventDefault()
    area.focus({ preventScroll: true })
    void selectFirstFile(images)
  }

  function onDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    if (pickerDisabled || !event.currentTarget.contains(event.target as Node)) return
    setDragActive(true)
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault()
    setDragActive(false)
    if (pickerDisabled || !event.currentTarget.contains(event.target as Node)) return
    void selectFirstFile(event.dataTransfer.files)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        action={
          <Link
            className="focus-ring inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-muted hover:text-foreground"
            href="/memories"
          >
            <Icon name="ArrowLeft" size="sm" />
            {t('memories.back_to_list')}
          </Link>
        }
        description={t('memories.photos_hint')}
        title={t('memories.add')}
      />

      <form
        className="card-soft flex flex-col gap-5 p-5 sm:p-6"
        onSubmit={(event) => {
          if (navigator.onLine === false) {
            event.preventDefault()
            return
          }
          return form.handleSubmit(submit)(event)
        }}
      >
        <div className="grid gap-6 lg:grid-cols-[1fr_1.05fr] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
            <Watch
              control={form.control}
              name="title"
              render={(title) => (
                <ControlledField
                  control={form.control}
                  description={`${title.trim().length}/${memoryFormSchema.shape.title.maxLength}`}
                  isDisabled={create.isFieldsLocked}
                  isRequired
                  label={t('memories.title_label')}
                  name="title"
                  placeholder={t('memories.title_placeholder')}
                />
              )}
            />
            <Watch
              control={form.control}
              name="caption"
              render={(caption) => (
                <ControlledField
                  control={form.control}
                  description={captionHint(caption)}
                  isDisabled={create.isFieldsLocked}
                  label={t('memories.caption')}
                  multiline
                  name="caption"
                  placeholder={t('memories.caption_placeholder')}
                />
              )}
            />
            <ControlledField
              control={form.control}
              isDisabled={create.isFieldsLocked}
              label={t('memories.memory_date')}
              name="memoryDate"
              type="date"
            />
            <div className="flex flex-wrap gap-2">
              {([0, -1] as const).map((offset) => (
                <Button
                  className="min-h-11"
                  isDisabled={dateShortcutsDisabled}
                  key={offset}
                  onPress={() => setQuickDate(offset)}
                  size="sm"
                  type="button"
                  variant="secondary"
                >
                  {offset === 0 ? t('memories.date_today') : t('memories.date_yesterday')}
                </Button>
              ))}
            </div>
          </div>

          <fieldset
            aria-describedby="memory-photo-paste-hint"
            aria-label={t('memories.photo_section_label')}
            className={`focus-ring m-0 flex min-w-0 flex-col gap-3 rounded-2xl border p-4 transition-colors ${
              dragActive
                ? 'border-accent bg-accent-soft/60'
                : 'border-border bg-surface-secondary/50'
            }`}
            onDragLeave={() => setDragActive(false)}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onPaste={onPickerPaste}
            tabIndex={-1}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                {draft && !needsLocalPhoto
                  ? t('memories.selected_photo')
                  : t('memories.photo_section_label')}
              </h2>
              <span
                aria-live="polite"
                className="inline-flex items-center gap-1.5 text-xs text-muted"
                role="status"
              >
                {create.isReconciling || create.isRunning ? <Spinner size="sm" /> : null}
                <span>{photoStatusText}</span>
              </span>
            </div>

            {draft ? (
              <div className="flex min-w-0 flex-col gap-3">
                {draft.previewUrl ? (
                  <div className="overflow-hidden rounded-xl border border-border bg-surface">
                    <PreviewImage
                      alt={draft.file?.name ?? t('memories.uploaded_photo')}
                      className="aspect-4/3 w-full object-contain"
                      key={`${acceptedPreviewCount}:${draft.previewUrl}`}
                      shouldAnimate={hasAcceptedPreview}
                      shouldReduceMotion={shouldReduceMotion}
                      src={draft.previewUrl}
                    />
                  </div>
                ) : (
                  <div className="flex aspect-4/3 w-full flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface px-4 text-center text-sm text-muted">
                    <Icon name="Image" size="lg" />
                    <span>
                      {draft.path
                        ? t('memories.resumed_photo')
                        : needsLocalPhoto
                          ? t('memories.restore_local_photo')
                          : t('memories.no_photo_selected')}
                    </span>
                  </div>
                )}

                <span className="min-w-0 truncate text-sm font-medium text-foreground">
                  {draft.file?.name ??
                    (draft.path ? t('memories.uploaded_photo') : t('memories.no_photo_selected'))}
                </span>

                {draft.prepared && draft.file ? (
                  <span className="text-xs text-muted">
                    {t('memories.prepared_photo_size', {
                      bytes: draft.file.size.toLocaleString('vi-VN'),
                    })}
                  </span>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {draft.file && draft.previewUrl ? (
                    <DraftPreviewAction
                      alt={draft.file.name}
                      key={`${userId}:${draft.previewUrl}`}
                      src={draft.previewUrl}
                    />
                  ) : null}
                  <Button
                    aria-describedby="memory-photo-paste-hint"
                    className="min-h-11"
                    data-photo-picker=""
                    isDisabled={pickerDisabled}
                    onPress={() => inputRef.current?.click()}
                    size="sm"
                    variant="secondary"
                  >
                    <Icon name="Camera" size="sm" />
                    {isSelecting
                      ? t('memories.validating_photo')
                      : needsLocalPhoto
                        ? t('memories.choose_photos')
                        : t('memories.choose_another')}
                  </Button>
                  <Button
                    className="min-h-11"
                    isDisabled={pickerDisabled}
                    onPress={clearSelected}
                    size="sm"
                    variant="ghost"
                  >
                    <Icon name="Trash2" size="sm" />
                    {t('memories.remove_photo')}
                  </Button>
                </div>

                {draft.status === 'error' ? (
                  <p className="text-xs text-danger-soft-foreground">
                    {draft.stage === 'save'
                      ? t('memories.retry_save')
                      : t('memories.upload_failed')}
                  </p>
                ) : null}
              </div>
            ) : (
              <button
                aria-describedby="memory-photo-paste-hint"
                className="focus-ring flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-field-border bg-surface px-5 py-8 text-center transition-colors hover:border-accent-soft-foreground/70 disabled:opacity-60"
                data-photo-picker=""
                disabled={pickerDisabled}
                onClick={() => inputRef.current?.click()}
                type="button"
              >
                <span
                  aria-hidden="true"
                  className="flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-foreground"
                >
                  <Icon name="Camera" size="lg" />
                </span>
                <span className="text-sm font-medium text-foreground">
                  {t('memories.drop_hint')}
                </span>
                <span className="text-xs text-muted">{t('memories.upload_hint')}</span>
                <span className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-field-border bg-surface-secondary px-3 py-1.5 text-xs font-medium text-foreground">
                  <Icon name="Image" size="sm" />
                  {isSelecting ? t('memories.validating_photo') : t('memories.choose_photos')}
                </span>
              </button>
            )}

            <div className="hidden pointer-coarse:block">
              <Button
                className="min-h-11"
                isDisabled={pickerDisabled}
                onPress={() => captureInputRef.current?.click()}
                size="sm"
                type="button"
                variant="secondary"
              >
                <Icon name="Camera" size="sm" />
                {t('memories.take_photo')}
              </Button>
            </div>
            <input
              accept="image/*"
              capture="environment"
              className="hidden"
              disabled={pickerDisabled}
              key={userId}
              onChange={onPhotoChange}
              ref={captureInputRef}
              type="file"
            />
            <input
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="hidden"
              multiple
              onChange={onPhotoChange}
              ref={inputRef}
              type="file"
            />

            <p className="text-xs text-muted" id="memory-photo-paste-hint">
              {t('memories.paste_photo_hint')}
            </p>
            <p className="text-xs text-muted">{t('memories.single_photo_rule')}</p>
            <p className="text-xs text-muted">{t('memories.storage_retention_note')}</p>
          </fieldset>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4">
          {create.pendingDraft && draft?.status !== 'saved' ? (
            <Alert role="status" status="accent">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{t('memories.pending_intent')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {dropNotice ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{dropNotice}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {formError ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{formError}</Alert.Title>
              </Alert.Content>
            </Alert>
          ) : null}

          {formActions.alert.kind === 'journal_read_failed' ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{memoryCreateUILabels.journalReadFailed}</Alert.Title>
                <Alert.Description>
                  <Button
                    className="min-h-11"
                    onPress={() => {
                      create.retryLoadPendingJournal()
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    {memoryCreateUILabels.reloadJournal}
                  </Button>
                </Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {formActions.alert.kind === 'journal_expired' ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{memoryCreateUILabels.journalExpired}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {formActions.alert.kind === 'journal_invalid' ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{memoryCreateUILabels.journalInvalid}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {formActions.alert.kind === 'journal_photo_conflict' ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{memoryCreateUILabels.journalPhotoConflict}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {formActions.alert.kind === 'journal' ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{journalAlertMessage(formActions.alert.stage)}</Alert.Title>
              </Alert.Content>
            </Alert>
          ) : null}

          {formActions.cleanupWarning ? (
            <Alert role="status" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Description>{memoryCreateUILabels.draftCleanupFailed}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {formActions.alert.kind === 'outcome_unknown' ? (
            <Alert role="alert" status="warning">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{t('memories.save_outcome_unknown')}</Alert.Title>
                <Alert.Description>{formActions.checkSaveStatusLabel}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {create.saved ? (
            <Alert role="status" status="success">
              <Alert.Indicator>
                <Icon name="CircleCheck" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{t('memories.created_success')}</Alert.Title>
                <Alert.Description>{t('memories.saved_one_body')}</Alert.Description>
                {create.savedMemoryId ? (
                  <Link
                    className="focus-ring inline-flex min-h-11 w-fit items-center rounded-lg px-2 text-sm font-medium underline"
                    href={`/memories/${encodeURIComponent(create.savedMemoryId)}`}
                    prefetch={false}
                  >
                    {t('memories.open')}
                  </Link>
                ) : null}
              </Alert.Content>
            </Alert>
          ) : null}

          {draft?.status === 'error' && !draft.outcomeUnknown && draft.stage === 'upload' ? (
            <Alert role="alert" status="danger">
              <Alert.Indicator>
                <Icon name="CircleAlert" size="sm" />
              </Alert.Indicator>
              <Alert.Content>
                <Alert.Title>{t('memories.upload_one_failed')}</Alert.Title>
                <Alert.Description>{t('memories.retry_save')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {browserOffline && canSave ? (
            <p className="text-sm text-muted" role="status">
              {t('memories.save_offline_hint')}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              aria-busy={create.isRunning || create.isReconciling || undefined}
              className="min-h-11"
              isDisabled={!canSave || browserOffline}
              isPending={create.isRunning}
              type="submit"
            >
              {create.isRunning ? (
                <Spinner color="current" size="sm" />
              ) : isRetryState ? (
                <Icon name="RefreshCw" size="sm" />
              ) : (
                <Icon name="Plus" size="sm" />
              )}
              {submitLabel}
            </Button>

            {canCheckSaveStatus ? (
              <Button
                className="min-h-11"
                isDisabled={
                  create.isRunning ||
                  create.isReconciling ||
                  create.isClearing ||
                  create.isCheckingStatus
                }
                isPending={create.isCheckingStatus}
                onPress={() => {
                  if (create.isCheckingStatus) return
                  void create.checkSaveStatus()
                }}
                type="button"
                variant="secondary"
              >
                {create.isCheckingStatus ? (
                  <Spinner color="current" size="sm" />
                ) : (
                  <Icon name="CircleAlert" size="sm" />
                )}
                {formActions.checkSaveStatusLabel}
              </Button>
            ) : null}

            {create.saved ? (
              <>
                <Button className="min-h-11" onPress={startAnother} variant="secondary">
                  <Icon name="Plus" size="sm" />
                  {t('memories.save_another')}
                </Button>
                <Button
                  className="min-h-11"
                  onPress={() => router.push('/memories')}
                  variant="tertiary"
                >
                  <Icon name="ArrowLeft" size="sm" />
                  {t('home.view_memories')}
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  )
}
