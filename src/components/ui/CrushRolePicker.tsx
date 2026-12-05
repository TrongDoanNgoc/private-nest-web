'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { Icon } from '@/components/ui/Icon'
import type { CrushRole } from '@/features/auth/types'
import { t } from '@/lib/i18n'

type CrushRolePickerProps = {
  title: string
  hint: string
  isSaving?: boolean
  error?: string
  onSelect: (role: CrushRole) => void
}

export function CrushRolePicker({
  title,
  hint,
  isSaving = false,
  error,
  onSelect,
}: CrushRolePickerProps) {
  return (
    <div
      aria-busy={isSaving || undefined}
      className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface-secondary/60 p-4"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <span
          aria-hidden="true"
          className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-foreground"
        >
          <Icon name="User" size="sm" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <p className="text-xs text-muted">{hint}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          isDisabled={isSaving}
          isPending={isSaving}
          onPress={() => onSelect('male')}
          variant="secondary"
        >
          <Icon name="User" size="sm" />
          <span>{t('invite.role_male')}</span>
        </Button>
        <Button
          isDisabled={isSaving}
          isPending={isSaving}
          onPress={() => onSelect('female')}
          variant="secondary"
        >
          <Icon name="User" size="sm" />
          <span>{t('invite.role_female')}</span>
        </Button>
        {isSaving ? <Spinner size="sm" /> : null}
      </div>
      {error ? (
        <Alert role="alert" status="danger">
          <Alert.Indicator>
            <Icon name="CircleAlert" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
    </div>
  )
}
