'use client'

import { ChevronDown } from '@gravity-ui/icons'
import { Accordion } from '@heroui/react'
import type { FaqItem } from '@/lib/marketing/seo'

type FaqSectionProps = {
  items: readonly FaqItem[]
}

export function FaqSection({ items }: FaqSectionProps) {
  const firstId = items[0]?.id

  return (
    <Accordion
      className="w-full rounded-2xl border border-border bg-surface"
      defaultExpandedKeys={firstId ? [firstId] : undefined}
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
  )
}
