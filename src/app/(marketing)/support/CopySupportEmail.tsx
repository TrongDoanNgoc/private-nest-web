'use client'

import { Alert, Button, Spinner } from '@heroui/react'
import { useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'

export function CopySupportEmail({ email }: { email: string }) {
  const [state, setState] = useState<'idle' | 'pending' | 'copied' | 'manual'>('idle')
  const pending = state === 'pending'

  async function copy() {
    if (pending) return
    setState('pending')
    try {
      await navigator.clipboard.writeText(email)
      setState('copied')
    } catch {
      setState('manual')
    }
  }

  return (
    <div className="flex max-w-md flex-col items-start gap-2">
      <Button
        aria-busy={pending || undefined}
        className="min-h-11"
        isPending={pending}
        onPress={copy}
        variant="secondary"
      >
        {pending ? <Spinner color="current" size="sm" /> : <Icon name="Copy" />}
        <span>{t('support.copy_email')}</span>
      </Button>
      {state === 'copied' ? (
        <Alert role="status" status="success">
          <Alert.Indicator>
            <Icon name="CircleCheck" size="sm" />
          </Alert.Indicator>
          <Alert.Content>
            <Alert.Title>{t('common.copied')}</Alert.Title>
          </Alert.Content>
        </Alert>
      ) : null}
      {state === 'manual' ? (
        <>
          <Alert role="alert" status="warning">
            <Alert.Indicator>
              <Icon name="CircleAlert" size="sm" />
            </Alert.Indicator>
            <Alert.Content>
              <Alert.Title>{t('support.copy_manual')}</Alert.Title>
            </Alert.Content>
          </Alert>
          <input
            aria-label={t('common.email')}
            className="focus-ring min-h-11 w-full min-w-0 rounded-xl border border-field-border bg-field px-3 text-field-foreground"
            onClick={(event) => event.currentTarget.select()}
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            value={email}
          />
        </>
      ) : null}
    </div>
  )
}
