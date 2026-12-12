import assert from 'node:assert/strict'
import { test } from 'node:test'
import manifest from '@/app/manifest'
import { t } from '@/lib/i18n'
import { SITE_CONFIG } from '@/lib/marketing/config'

const ICON = { src: SITE_CONFIG.icon, sizes: '1024x1024', type: 'image/png' }

test('manifest keeps the marketing start_url', () => {
  assert.equal(manifest().start_url, '/')
})

test('manifest exposes the installed app shortcuts in Vietnamese', () => {
  const { icons, shortcuts } = manifest()
  assert.deepEqual(icons, [ICON])
  assert.deepEqual(shortcuts, [
    {
      name: t('memories.add'),
      short_name: t('memories.add'),
      url: '/memories/new',
      icons: [ICON],
    },
    {
      name: t('nav.memories'),
      short_name: t('nav.memories'),
      url: '/memories',
      icons: [ICON],
    },
  ])
})
