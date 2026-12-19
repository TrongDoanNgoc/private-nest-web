'use client'

import { ChevronDown } from '@gravity-ui/icons'
import { Accordion, Button, Input, Label } from '@heroui/react'
import Link from 'next/link'
import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from '@/components/ui/Icon'
import { t } from '@/lib/i18n'
import type { FaqItem } from '@/lib/marketing/seo'

type FaqSectionProps = {
  items: readonly FaqItem[]
}

function foldSearch(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim()
}

export function FaqSection({ items }: FaqSectionProps) {
  const groupId = useId()
  const searchId = useId()
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const needle = foldSearch(query)
  const visibleItems = needle
    ? items.filter(({ question, answer }) =>
        [question, answer].some((text) => foldSearch(text).includes(needle)),
      )
    : items
  const [expandedKeys, setExpandedKeys] = useState(
    () => new Set<string | number>(items.slice(0, 1).map((item) => item.id)),
  )
  const allExpanded = visibleItems.every((item) => expandedKeys.has(item.id))

  useEffect(() => {
    function revealAnswer() {
      const item = items.find(({ id }) => window.location.hash === `#${id}`)
      if (!item) return
      if (!document.getElementById(item.id)) {
        flushSync(() => setQuery(''))
      }
      setExpandedKeys((keys) => (keys.has(item.id) ? keys : new Set(keys).add(item.id)))
      document.getElementById(item.id)?.scrollIntoView({ block: 'start' })
    }

    const frame = requestAnimationFrame(revealAnswer)
    window.addEventListener('hashchange', revealAnswer)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('hashchange', revealAnswer)
    }
  }, [items])

  return (
    <>
      <div className="mb-4 grid gap-2">
        <Label htmlFor={searchId}>{t('marketing.faq_search')}</Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="min-h-11 min-w-0 flex-1"
            id={searchId}
            onChange={(event) => setQuery(event.target.value)}
            ref={searchRef}
            type="search"
            value={query}
          />
          {query ? (
            <Button
              className="min-h-11"
              onPress={() => {
                setQuery('')
                searchRef.current?.focus()
              }}
              type="button"
              variant="secondary"
            >
              {t('marketing.faq_clear_search')}
            </Button>
          ) : null}
        </div>
      </div>
      {visibleItems.length === 0 ? (
        <p className="text-sm text-muted" role="status">
          {t('marketing.faq_no_matches')}
        </p>
      ) : null}
      {visibleItems.length > 1 ? (
        <div className="mb-3 flex justify-end">
          <Button
            aria-controls={groupId}
            aria-expanded={allExpanded}
            className="min-h-11"
            onPress={() =>
              setExpandedKeys((keys) => {
                const next = new Set(keys)
                for (const { id } of visibleItems) {
                  if (allExpanded) next.delete(id)
                  else next.add(id)
                }
                return next
              })
            }
            type="button"
            variant="secondary"
          >
            {t(allExpanded ? 'marketing.faq_collapse_all' : 'marketing.faq_expand_all')}
          </Button>
        </div>
      ) : null}
      <Accordion
        allowsMultipleExpanded
        className="w-full rounded-2xl border border-border bg-surface"
        expandedKeys={expandedKeys}
        id={groupId}
        onExpandedChange={setExpandedKeys}
        variant="surface"
      >
        {visibleItems.map((item) => (
          <Accordion.Item id={item.id} key={item.id}>
            <div className="flex scroll-mt-20 items-center pr-1" id={item.id}>
              <Accordion.Heading className="min-w-0 flex-1">
                <Accordion.Trigger className="focus-ring gap-4 py-4 text-left text-base font-medium text-foreground">
                  <span className="min-w-0 flex-1">{item.question}</span>
                  <Accordion.Indicator className="text-muted">
                    <ChevronDown aria-hidden="true" className="size-4" focusable="false" />
                  </Accordion.Indicator>
                </Accordion.Trigger>
              </Accordion.Heading>
              <Link
                aria-label={item.question}
                className="focus-ring flex size-11 shrink-0 items-center justify-center rounded-full text-link hover:bg-surface-secondary"
                href={`/#${item.id}`}
                onNavigate={() => setExpandedKeys((keys) => new Set(keys).add(item.id))}
                prefetch={false}
              >
                <Icon name="Link" size="sm" />
              </Link>
            </div>
            <Accordion.Panel>
              <Accordion.Body className="pb-5 text-sm leading-relaxed text-muted">
                {item.answer}
              </Accordion.Body>
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </>
  )
}
