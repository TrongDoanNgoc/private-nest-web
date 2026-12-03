'use client'

import { Alert, Avatar, Button, Modal, Spinner } from '@heroui/react'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'
import { MemoryImage } from '@/components/ui/MemoryImage'
import { StatePanel } from '@/components/ui/StatePanel'
import { useCurrentUser } from '@/features/auth/context/CurrentUserContext'
import { useRelationship } from '@/features/auth/hooks/useProfile'
import { useDeleteMemory, useMemory, useUpdateMemory } from '@/features/memories/hooks/useMemories'
import {
  emptyMemoryForm,
  type MemoryFormValues,
  memoryFormSchema,
} from '@/features/memories/schema'
import { toAppError } from '@/lib/errors'
import { formatDate, formatDateTime, initials } from '@/lib/format'
import { t } from '@/lib/i18n'

export function MemoryDetailView({ memoryId }: { memoryId: string }) {
  const router = useRouter()
  const { userId } = useCurrentUser()
  const relationship = useRelationship(userId)
  const memoryQuery = useMemory(memoryId)
  const update = useUpdateMemory()
  const remove = useDeleteMemory()
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const form = useForm<MemoryFormValues>({
    resolver: zodResolver(memoryFormSchema),
    defaultValues: emptyMemoryForm,
  })

  const memory = memoryQuery.data
  const isOwn = memory?.userId === userId

  useEffect(() => {
    if (!memory) return
    form.reset({
      title: memory.title,
      caption: memory.caption ?? '',
      memoryDate: memory.memoryDate ?? '',
    })
  }, [memory, form])

  if (memoryQuery.isLoading) return <StatePanel status="loading" />

  if (memoryQuery.isError) {
    return (
      <StatePanel
        description={t('errors.generic_body')}
        onRetry={() => void memoryQuery.refetch()}
        status="error"
      />
    )
  }

  if (!memory) {
    return (
      <StatePanel
        action={
          <Button onPress={() => router.push('/memories')} size="sm" variant="secondary">
            {t('memories.back_to_list')}
          </Button>
        }
        description={t('memories.not_found_body')}
        status="error"
        title={t('memories.not_found_title')}
      />
    )
  }

  const partnerId = relationship.data?.partnerId ?? null
  const isPartner = Boolean(partnerId && memory.userId === partnerId)
  const creatorName =
    memory.creatorDisplayName ?? (isOwn ? t('common.you') : t('memories.creator_unknown'))
  const shareLabel = isOwn
    ? t('memories.owned_by_you')
    : isPartner
      ? t('memories.shared_by_partner')
      : t('memories.shared_by', { name: creatorName })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          className="focus-ring rounded-full px-3 py-1.5 text-sm font-medium text-muted hover:text-foreground"
          href="/memories"
        >
          ← {t('memories.back_to_list')}
        </Link>
        {isOwn ? (
          <div className="flex gap-2">
            <Button onPress={() => setEditOpen(true)} size="sm" variant="secondary">
              {t('common.edit')}
            </Button>
            <Button onPress={() => setDeleteOpen(true)} size="sm" variant="danger-soft">
              {t('common.delete')}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="flex flex-col gap-3">
          {memory.videoUrl ? (
            <video
              className="w-full rounded-3xl bg-black shadow-sm"
              controls
              playsInline
              poster={memory.posterUrl ?? undefined}
              preload="metadata"
              src={memory.videoUrl}
            />
          ) : (
            <MemoryImage
              alt={memory.title}
              className="aspect-4/3 w-full rounded-3xl object-cover shadow-sm"
              onRetry={() => void memoryQuery.refetch()}
              src={memory.imageUrl ?? memory.posterUrl}
            />
          )}
          {memory.photoPath && !memory.imageUrl ? (
            <Alert status="warning">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>{t('memories.permission_denied_title')}</Alert.Title>
                <Alert.Description>{t('memories.permission_denied_body')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
        </div>

        <div className="card-soft flex flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {memory.title}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>{formatDate(memory.memoryDate ?? memory.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{t('memories.updated_at', { date: formatDateTime(memory.updatedAt) })}</span>
            </div>
            <span className="w-fit rounded-full bg-accent-soft/70 px-3 py-1 text-xs font-medium text-accent-soft-foreground">
              {shareLabel}
            </span>
            <p className="text-xs text-muted">{t('memories.visibility_note')}</p>
          </div>

          {memory.caption ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground">
              {memory.caption}
            </p>
          ) : (
            <p className="text-sm text-muted">{t('memories.caption_placeholder')}</p>
          )}

          <div className="mt-auto flex items-center gap-3 border-t border-border pt-4">
            <Avatar className="size-9">
              {memory.creatorAvatarUrl ? (
                <Avatar.Image alt={creatorName} src={memory.creatorAvatarUrl} />
              ) : null}
              <Avatar.Fallback className="text-xs">
                {initials(memory.creatorDisplayName, creatorName)}
              </Avatar.Fallback>
            </Avatar>
            <div className="flex flex-col">
              <span className="text-xs text-muted">{t('memories.created_by')}</span>
              <span className="text-sm font-medium text-foreground">{creatorName}</span>
            </div>
          </div>

          {!isOwn ? (
            <Alert status="default">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{t('memories.read_only_partner')}</Alert.Description>
              </Alert.Content>
            </Alert>
          ) : null}
        </div>
      </div>

      <Modal.Backdrop isOpen={editOpen} onOpenChange={setEditOpen}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-lg">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>{t('memories.edit_title')}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <form
                className="flex flex-col gap-4"
                onSubmit={form.handleSubmit((values) => {
                  update.mutate(
                    {
                      memoryId,
                      values: {
                        title: values.title,
                        caption: values.caption || null,
                        memoryDate: values.memoryDate || null,
                      },
                    },
                    { onSuccess: () => setEditOpen(false) },
                  )
                })}
              >
                <ControlledField
                  control={form.control}
                  isRequired
                  label={t('memories.title_label')}
                  name="title"
                />
                <ControlledField
                  control={form.control}
                  label={t('memories.caption')}
                  name="caption"
                />
                <ControlledField
                  control={form.control}
                  label={t('memories.memory_date')}
                  name="memoryDate"
                  type="date"
                />
                {update.isError ? (
                  <Alert status="danger">
                    <Alert.Indicator />
                    <Alert.Content>
                      <Alert.Title>{t('common.error_title')}</Alert.Title>
                    </Alert.Content>
                  </Alert>
                ) : null}
                <Button isDisabled={update.isPending} type="submit">
                  {update.isPending ? <Spinner color="current" size="sm" /> : null}
                  {update.isPending ? t('common.saving') : t('common.save')}
                </Button>
              </form>
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>

      <Modal.Backdrop isOpen={deleteOpen} onOpenChange={setDeleteOpen}>
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-md">
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>{t('memories.delete_title')}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <p className="text-sm text-muted">{t('memories.delete_body')}</p>
              {remove.isError ? (
                <Alert status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>{t('common.error_title')}</Alert.Title>
                    <Alert.Description>{toAppError(remove.error).message}</Alert.Description>
                  </Alert.Content>
                </Alert>
              ) : null}
              {remove.cleanupPaths ? (
                <Alert status="warning">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>{t('memories.delete_cleanup_pending')}</Alert.Title>
                    {remove.retryCleanup.isError ? (
                      <Alert.Description>
                        {toAppError(remove.retryCleanup.error).message}
                      </Alert.Description>
                    ) : null}
                  </Alert.Content>
                </Alert>
              ) : null}
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="secondary">
                {t('common.cancel')}
              </Button>
              {remove.cleanupPaths ? (
                <Button
                  isDisabled={remove.retryCleanup.isPending}
                  onPress={() =>
                    remove.retryCleanup.mutate(undefined, {
                      onSuccess: () => router.push('/memories'),
                    })
                  }
                  variant="secondary"
                >
                  {remove.retryCleanup.isPending ? <Spinner color="current" size="sm" /> : null}
                  {t('memories.delete_cleanup_retry')}
                </Button>
              ) : (
                <Button
                  isDisabled={remove.isPending}
                  onPress={() =>
                    remove.mutate(memoryId, {
                      onSuccess: (result) => {
                        if (!result.cleanupFailed) router.push('/memories')
                      },
                    })
                  }
                  variant="danger"
                >
                  {remove.isPending ? <Spinner color="current" size="sm" /> : null}
                  {t('memories.delete_confirm')}
                </Button>
              )}
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </div>
  )
}
