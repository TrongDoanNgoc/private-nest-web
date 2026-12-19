import Image from 'next/image'
import { useId } from 'react'
import { ScreenshotPreviewAction } from '@/components/marketing/ScreenshotPreviewAction'
import { t } from '@/lib/i18n'
import {
  APP_SCREENSHOTS,
  PHONE_IMAGE_SIZES,
  SCREENSHOT_ALT_KEYS,
  type ScreenshotKey,
} from '@/lib/marketing/config'
import { PHONE_FRAME_PALETTE } from '@/lib/marketing/ogPalette'

const PHONE_WIDTH = 433
const PHONE_HEIGHT = 882
const SCREEN_X = 21.25
const SCREEN_Y = 19.25
const SCREEN_WIDTH = 389.5
const SCREEN_HEIGHT = 843.5
const SCREEN_RADIUS = 55.75

const ISLAND_W = 96
const ISLAND_H = 28
const ISLAND_X = SCREEN_X + (SCREEN_WIDTH - ISLAND_W) / 2
const ISLAND_Y = SCREEN_Y + 10

const SCREEN_STYLE = {
  left: `${(SCREEN_X / PHONE_WIDTH) * 100}%`,
  top: `${(SCREEN_Y / PHONE_HEIGHT) * 100}%`,
  width: `${(SCREEN_WIDTH / PHONE_WIDTH) * 100}%`,
  height: `${(SCREEN_HEIGHT / PHONE_HEIGHT) * 100}%`,
  borderRadius: `${(SCREEN_RADIUS / SCREEN_WIDTH) * 100}% / ${(SCREEN_RADIUS / SCREEN_HEIGHT) * 100}%`,
}

const ISLAND_STYLE = {
  left: `${(ISLAND_X / PHONE_WIDTH) * 100}%`,
  top: `${(ISLAND_Y / PHONE_HEIGHT) * 100}%`,
  width: `${(ISLAND_W / PHONE_WIDTH) * 100}%`,
  height: `${(ISLAND_H / PHONE_HEIGHT) * 100}%`,
}

export type PhoneCrop = 'full' | 'peek' | 'half'

const CROP_FACTOR: Record<PhoneCrop, number> = {
  full: 1,
  peek: 0.72,
  half: 0.54,
}

type PhoneMockupProps = {
  screenshot: ScreenshotKey
  crop?: PhoneCrop
  fade?: boolean
  priority?: boolean
  className?: string
}

function PhoneFrame({
  src,
  alt,
  priority,
  className,
}: {
  src: string
  alt: string
  priority: boolean
  className?: string
}) {
  const uid = useId().replace(/:/g, '')
  const maskId = `phone-screen-mask-${uid}`

  return (
    <div
      className={[
        'relative inline-block w-full max-w-full align-middle leading-none drop-shadow-xl',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ aspectRatio: `${PHONE_WIDTH} / ${PHONE_HEIGHT}` }}
    >
      <div className="absolute z-0 overflow-hidden bg-surface" style={SCREEN_STYLE}>
        <Image
          alt={alt}
          className="object-cover object-top"
          fill
          priority={priority}
          sizes={PHONE_IMAGE_SIZES}
          src={src}
        />
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute z-20 rounded-full bg-foreground"
        style={ISLAND_STYLE}
      />

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 size-full"
        fill="none"
        focusable="false"
        viewBox={`0 0 ${PHONE_WIDTH} ${PHONE_HEIGHT}`}
      >
        <g mask={`url(#${maskId})`}>
          <path
            d="M2 73C2 32.6832 34.6832 0 75 0H357C397.317 0 430 32.6832 430 73V809C430 849.317 397.317 882 357 882H75C34.6832 882 2 849.317 2 809V73Z"
            fill={PHONE_FRAME_PALETTE.frame}
          />
          <path
            d="M0 171C0 170.448 0.447715 170 1 170H3V204H1C0.447715 204 0 203.552 0 203V171Z"
            fill={PHONE_FRAME_PALETTE.button}
          />
          <path
            d="M1 234C1 233.448 1.44772 233 2 233H3.5V300H2C1.44772 300 1 299.552 1 299V234Z"
            fill={PHONE_FRAME_PALETTE.button}
          />
          <path
            d="M1 319C1 318.448 1.44772 318 2 318H3.5V385H2C1.44772 385 1 384.552 1 384V319Z"
            fill={PHONE_FRAME_PALETTE.button}
          />
          <path
            d="M430 279H432C432.552 279 433 279.448 433 280V384C433 384.552 432.552 385 432 385H430V279Z"
            fill={PHONE_FRAME_PALETTE.button}
          />
          <path
            d="M6 74C6 35.3401 37.3401 4 76 4H356C394.66 4 426 35.3401 426 74V808C426 846.66 394.66 878 356 878H76C37.3401 878 6 846.66 6 808V74Z"
            fill={PHONE_FRAME_PALETTE.frameEdge}
          />
        </g>

        <path
          d="M174 5H258V5.5C258 6.60457 257.105 7.5 256 7.5H176C174.895 7.5 174 6.60457 174 5.5V5Z"
          fill={PHONE_FRAME_PALETTE.speaker}
          opacity="0.35"
        />

        <path
          d={`M${SCREEN_X} 75C${SCREEN_X} 44.2101 46.2101 ${SCREEN_Y} 77 ${SCREEN_Y}H355C385.79 ${SCREEN_Y} 410.75 44.2101 410.75 75V807C410.75 837.79 385.79 862.75 355 862.75H77C46.2101 862.75 ${SCREEN_X} 837.79 ${SCREEN_X} 807V75Z`}
          fill={PHONE_FRAME_PALETTE.frame}
          mask={`url(#${maskId})`}
          stroke={PHONE_FRAME_PALETTE.screenStroke}
          strokeWidth="1"
        />

        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse">
            <rect
              fill={PHONE_FRAME_PALETTE.maskKeep}
              height={PHONE_HEIGHT}
              width={PHONE_WIDTH}
              x="0"
              y="0"
            />
            <rect
              fill={PHONE_FRAME_PALETTE.maskCut}
              height={SCREEN_HEIGHT}
              rx={SCREEN_RADIUS}
              ry={SCREEN_RADIUS}
              width={SCREEN_WIDTH}
              x={SCREEN_X}
              y={SCREEN_Y}
            />
          </mask>
        </defs>
      </svg>
    </div>
  )
}

export function PhoneMockup({
  screenshot,
  crop = 'full',
  fade = false,
  priority = false,
  className,
}: PhoneMockupProps) {
  const src = APP_SCREENSHOTS[screenshot]
  const alt = t(SCREENSHOT_ALT_KEYS[screenshot])

  const frame = <PhoneFrame alt={alt} priority={priority} src={src} />

  return (
    <div className={['relative max-w-full', className].filter(Boolean).join(' ')}>
      {crop === 'full' && !fade ? (
        frame
      ) : (
        <div
          className="overflow-hidden"
          style={{
            aspectRatio: `${PHONE_WIDTH} / ${Math.round(PHONE_HEIGHT * CROP_FACTOR[crop])}`,
          }}
        >
          {frame}
        </div>
      )}
      {fade ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-background to-transparent"
        />
      ) : null}
      {screenshot !== 'dates' ? (
        <ScreenshotPreviewAction alt={alt} screenshot={screenshot} />
      ) : null}
    </div>
  )
}
