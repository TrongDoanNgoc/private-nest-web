'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { type DragEvent, useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { PageHeader } from '@/components/ui/PageHeader'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useProfile } from '@/features/auth/hooks/useProfile'
import { type PhotoSaveStatus, useCreateMemory } from '@/features/memories/hooks/useCreateMemory'
import {
  emptyMemoryForm,
  type MemoryFormValues,
  memoryFormSchema,
} from '@/features/memories/schema'
import { countOwnMemories } from '@/features/memories/services/memory.service'
import {
  isSupportedImage,
  prepareStaticImage,
} from '@/features/memories/services/memoryPhoto.service'
import { createSelectionGate, resolveFirstMemoryFlag } from '@/features/memories/utils/writeGuards'
import { todayIsoDate } from '@/lib/format'
import { t } from '@/lib/i18n'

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
  if (isHeicLike(file)) return t('memories.heic_decode_failed')
  return t('memories.image_decode_failed')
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
  const selectionGate = useRef(createSelectionGate()).current
  const [dragActive, setDragActive] = useState(false)
  const [formError, setFormError] = useState('')
  const [dropNotice, setDropNotice] = useState('')
  const [isSelecting, setIsSelecting] = useState(false)
  const form = useForm<MemoryFormValues>({
    resolver: zodResolver(memoryFormSchema),
    defaultValues: { ...emptyMemoryForm, memoryDate: todayIsoDate() },
  })

  useEffect(() => {
    if (!create.pendingDraft) return
    form.reset({
      title: create.pendingDraft.title,
      caption: create.pendingDraft.caption,
      memoryDate: create.pendingDraft.memoryDate,
    })
  }, [create.pendingDraft, form])

  async function submit(values: MemoryFormValues) {
    if (!create.draft) {
      setFormError(t('memories.no_photo_selected'))
      return
    }
    if (create.saved || create.isRunning || create.isReconciling || isSelecting) return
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

  async function selectFirstFile(files: FileList | null) {
    if (!files || files.length === 0) return
    if (!create.canReplace) {
      setDropNotice(t('memories.save_in_progress'))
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
    if (!isSupportedImage(file)) {
      if (selectionGate.isCurrent(token)) {
        setDropNotice(t('memories.unsupported_photo'))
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
    if (!create.canReplace) {
      setDropNotice(t('memories.save_in_progress'))
      setIsSelecting(false)
      return
    }

    const applied = create.selectFile(prepared, { prepared: true })
    if (!applied) setDropNotice(t('memories.save_in_progress'))
    if (selectionGate.isCurrent(token)) setIsSelecting(false)
  }

  function clearSelected() {
    void create.clearDraft().then((cleared) => {
      if (!cleared) setDropNotice(t('memories.save_in_progress'))
    })
  }

  function onDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault()
    setDragActive(false)
    if (create.isRunning) return
    void selectFirstFile(event.dataTransfer.files)
  }

  const draft = create.draft
  const hasPayload = Boolean(draft?.file) || Boolean(draft?.path)
  const canSave =
    Boolean(draft) &&
    hasPayload &&
    !create.isRunning &&
    !create.isReconciling &&
    !create.saved &&
    !isSelecting &&
    !form.formState.isSubmitting
  const saveLabel =
    draft?.outcomeUnknown || draft?.status === 'error'
      ? t('memories.retry_save')
      : t('memories.save_memory')

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        action={
          <Link
            className="focus-ring rounded-full px-4 py-2 text-sm font-medium text-muted hover:text-foreground"
            href="/memories"
          >
            {t('memories.back_to_list')}
          </Link>
        }
        description={t('memories.photos_hint')}
        title={t('memories.add')}
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_1.05fr]">
        <form
          className="card-soft flex flex-col gap-4 p-5 sm:p-6"
          onSubmit={form.handleSubmit(submit)}
        >
          <ControlledField
            control={form.control}
            isDisabled={create.isFieldsLocked}
            isRequired
            label={t('memories.title_label')}
            name="title"
            placeholder={t('memories.title_placeholder')}
          />
          <ControlledField
            control={form.control}
            isDisabled={create.isFieldsLocked}
            label={t('memories.caption')}
            name="caption"
            placeholder={t('memories.caption_placeholder')}
          />
          <ControlledField
            control={form.control}
            isDisabled={create.isFieldsLocked}
            label={t('memories.memory_date')}
            name="memoryDate"
            type="date"
          />

          <div className="flex flex-col gap-3">
            <button
              className={`flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors disabled:opacity-60 ${
                dragActive
                  ? 'border-accent bg-accent-soft/60'
                  : 'border-border bg-surface-secondary/50'
              }`}
              disabled={create.isRunning || create.saved || !create.canReplace || isSelecting}
              onClick={() => inputRef.current?.click()}
              onDragLeave={() => setDragActive(false)}
              onDragOver={(event) => {
                event.preventDefault()
                setDragActive(true)
              }}
              onDrop={onDrop}
              type="button"
            >
              <span aria-hidden="true" className="text-2xl text-accent-soft-foreground">
                ＋
              </span>
              <span className="text-sm font-medium text-foreground">{t('memories.drop_hint')}</span>
              <span className="text-xs text-muted">{t('memories.upload_hint')}</span>
              <span className="mt-1 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground">
                {isSelecting
                  ? t('memories.validating_photo')
                  : draft
                    ? t('memories.choose_another')
                    : t('memories.choose_photos')}
              </span>
            </button>
            <input
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="hidden"
              onChange={(event) => {
                void selectFirstFile(event.target.files)
                event.target.value = ''
              }}
              ref={inputRef}
              type="file"
            />
          </div>

          {create.pendingDraft && draft?.status !== 'saved' ? (
            <Alert status="accent">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{t('memories.pending_intent')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {dropNotice ? (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{dropNotice}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {formError ? (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{formError}</Alert.Title>
              </Alert.Content>
            </Alert>
          ) : null}

          {draft?.status === 'error' && draft.outcomeUnknown ? (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('memories.save_outcome_unknown')}</Alert.Title>
              </Alert.Content>
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button isDisabled={!canSave} type="submit">
              {create.isRunning ? <Spinner color="current" size="sm" /> : null}
              {create.isRunning ? t('memories.saving_memory') : saveLabel}
            </Button>
            {draft?.status === 'error' ? (
              <Button
                isDisabled={create.isRunning || isSelecting}
                onPress={() => void form.handleSubmit(submit)()}
                variant="secondary"
              >
                {t('memories.retry_failed')}
              </Button>
            ) : null}
          </div>

          {create.saved ? (
            <Alert status="success">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('memories.created_success')}</Alert.Title>
                <Alert.Description>{t('memories.saved_one_body')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {draft?.status === 'error' ? (
            <Alert status="danger">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('memories.upload_one_failed')}</Alert.Title>
                <Alert.Description>{t('memories.retry_save')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}

          {create.saved ? (
            <Button fullWidth onPress={clearSelected} variant="secondary">
              {t('memories.save_another')}
            </Button>
          ) : null}
        </form>

        <div className="card-soft flex flex-col gap-3 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              {t('memories.selected_photo')}
            </h2>
            <span className="text-xs text-muted">
              {draft ? STATUS_LABEL[draft.status] : t('memories.no_photo_selected')}
            </span>
          </div>

          {draft ? (
            <div className="flex flex-col gap-3">
              {draft.previewUrl ? (
                <img
                  alt={draft.file?.name ?? t('memories.uploaded_photo')}
                  className="aspect-4/3 w-full rounded-2xl object-cover"
                  src={draft.previewUrl}
                />
              ) : (
                <div className="flex aspect-4/3 w-full items-center justify-center rounded-2xl bg-surface-secondary px-4 text-center text-sm text-muted">
                  {t('memories.resumed_photo')}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm text-foreground">
                  {draft.file?.name ?? t('memories.uploaded_photo')}
                </span>
                <Button
                  isDisabled={create.isRunning || create.saved || !create.canReplace}
                  onPress={clearSelected}
                  size="sm"
                  variant="ghost"
                >
                  {t('memories.remove_photo')}
                </Button>
              </div>
              {draft.status === 'error' ? (
                <p className="text-xs text-danger">
                  {draft.stage === 'save' ? t('memories.retry_save') : t('memories.upload_failed')}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="rounded-2xl bg-surface-secondary/60 px-4 py-10 text-center text-sm text-muted">
              {t('memories.no_photo_selected')}
            </p>
          )}

          <p className="text-xs text-muted">{t('memories.single_photo_rule')}</p>
          <p className="text-xs text-muted">{t('memories.storage_retention_note')}</p>

          {create.saved ? (
            <Button fullWidth onPress={() => router.push('/memories')} variant="secondary">
              {t('home.view_memories')}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
