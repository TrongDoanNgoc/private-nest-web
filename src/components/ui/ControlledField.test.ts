import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useForm } from 'react-hook-form'
import { ControlledField } from '@/components/ui/ControlledField'

type Values = { caption: string }

function Harness({ multiline }: { multiline?: boolean }) {
  const { control } = useForm<Values>({
    defaultValues: { caption: 'Dòng một\nDòng hai' },
  })

  return createElement(ControlledField<Values>, {
    control,
    label: 'Chú thích',
    multiline,
    name: 'caption',
  })
}

test('a multiline field renders a labelled textarea that keeps line breaks', () => {
  const html = renderToStaticMarkup(createElement(Harness, { multiline: true }))

  assert.match(html, /<textarea/)
  assert.doesNotMatch(html, /<input/)
  assert.match(html, /Chú thích/)
  assert.match(html, /aria-labelledby="[^"]+"/)
  assert.match(html, /Dòng một\nDòng hai/)
})

test('the default field still renders a single-line input', () => {
  const html = renderToStaticMarkup(createElement(Harness, {}))

  assert.match(html, /<input/)
  assert.doesNotMatch(html, /<textarea/)
})
