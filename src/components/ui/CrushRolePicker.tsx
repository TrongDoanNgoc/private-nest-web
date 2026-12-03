'use client'

import { Button, Spinner } from '@heroui/react'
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
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-secondary/60 p-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted">{hint}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button isDisabled={isSaving} onPress={() => onSelect('male')} variant="secondary">
          <span aria-hidden="true">👦</span>
          {t('invite.role_male')}
        </Button>
        <Button isDisabled={isSaving} onPress={() => onSelect('female')} variant="secondary">
          <span aria-hidden="true">👧</span>
          {t('invite.role_female')}
        </Button>
        {isSaving ? <Spinner size="sm" /> : null}
      </div>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  )
}
