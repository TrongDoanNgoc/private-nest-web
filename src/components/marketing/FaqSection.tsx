'use client'

import { ChevronDown } from '@gravity-ui/icons'
import { Accordion, Button } from '@heroui/react'
import { useId, useState } from 'react'
import { t } from '@/lib/i18n'
import type { FaqItem } from '@/lib/marketing/seo'

type FaqSectionProps = {
  items: readonly FaqItem[]
}

export function FaqSection({ items }: FaqSectionProps) {
  const groupId = useId()
  const [expandedKeys, setExpandedKeys] = useState(
    () => new Set<string | number>(items.slice(0, 1).map((item) => item.id)),
  )
  const allExpanded = items.every((item) => expandedKeys.has(item.id))

  return (
    <>
      {items.length > 1 ? (
        <div className="mb-3 flex justify-end">
          <Button
            aria-controls={groupId}
            aria-expanded={allExpanded}
            className="min-h-11"
            onPress={() =>
              setExpandedKeys(new Set(allExpanded ? [] : items.map((item) => item.id)))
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
        {items.map((item) => (
          <Accordion.Item id={item.id} key={item.id}>
            <Accordion.Heading>
              <Accordion.Trigger className="focus-ring gap-4 py-4 text-left text-base font-medium text-foreground">
                <span className="min-w-0 flex-1">{item.question}</span>
                <Accordion.Indicator className="text-muted">
                  <ChevronDown aria-hidden="true" className="size-4" focusable="false" />
                </Accordion.Indicator>
              </Accordion.Trigger>
            </Accordion.Heading>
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
