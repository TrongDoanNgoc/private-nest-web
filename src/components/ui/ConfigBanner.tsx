'use client'

import { Alert } from '@heroui/react'
import { isSupabaseConfigured, missingSupabaseEnv } from '@/lib/env'
import { t } from '@/lib/i18n'

export function ConfigBanner() {
  if (isSupabaseConfigured) return null

  return (
    <Alert status="warning">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{t('errors.config_title')}</Alert.Title>
        <Alert.Description>
          {t('errors.config_body')}
          {missingSupabaseEnv.length > 0 ? ` (${missingSupabaseEnv.join(', ')})` : ''}
        </Alert.Description>
      </Alert.Content>
    </Alert>
  )
}
