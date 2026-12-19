'use client'

import { MagnifierPlus } from '@gravity-ui/icons'
import { Button, Modal } from '@heroui/react'
import Image from 'next/image'
import { t } from '@/lib/i18n'
import { APP_SCREENSHOTS, type ScreenshotKey } from '@/lib/marketing/config'

export function ScreenshotPreviewAction({
  screenshot,
  alt,
}: {
  screenshot: Exclude<ScreenshotKey, 'dates'>
  alt: string
}) {
  return (
    <Modal>
      <Button
        aria-label={t('memories.full_image_title', { title: alt })}
        className="focus-ring absolute inset-0 z-30 h-full w-full min-w-0 cursor-zoom-in items-start justify-end bg-transparent p-1 hover:bg-transparent"
        variant="ghost"
      >
        <span className="rounded-full border border-border bg-surface p-1.5 text-foreground shadow-surface">
          <MagnifierPlus aria-hidden="true" className="size-4" />
        </span>
      </Button>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="full">
          <Modal.Dialog className="flex h-dvh max-h-dvh flex-col gap-2 bg-surface p-3">
            <Modal.Header className="mx-auto flex w-full max-w-[600px] shrink-0 flex-row items-center justify-between gap-2 p-0">
              <Modal.Heading className="text-base font-semibold">{alt}</Modal.Heading>
              <Button className="min-h-11 shrink-0" slot="close" variant="secondary">
                {t('common.close')}
              </Button>
            </Modal.Header>
            <Modal.Body className="min-h-0 overflow-y-auto">
              <Image
                alt={alt}
                className="mx-auto block h-auto w-full max-w-[600px]"
                height={1304}
                sizes="(max-width: 624px) 100vw, 600px"
                src={APP_SCREENSHOTS[screenshot]}
                width={600}
              />
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  )
}
