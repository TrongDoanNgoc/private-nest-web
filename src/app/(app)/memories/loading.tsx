import { Skeleton } from '@heroui/react'
import { t } from '@/lib/i18n'

const memoryCardSkeletonKeys = [
  'memory-skeleton-a',
  'memory-skeleton-b',
  'memory-skeleton-c',
] as const

export default function MemoriesRouteLoading() {
  return (
    <div className="flex flex-col gap-6" role="status">
      <span className="sr-only">{t('states.loading')}</span>

      <div aria-hidden="true" className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton animationType="none" className="h-8 w-full max-w-xs rounded-lg" />
            <Skeleton animationType="none" className="h-4 w-full max-w-md rounded-lg" />
          </div>
          <Skeleton animationType="none" className="h-10 w-32 shrink-0 rounded-full" />
        </div>

        <div className="flex flex-wrap gap-2">
          <Skeleton animationType="none" className="h-10 w-24 rounded-full" />
          <Skeleton animationType="none" className="h-10 w-28 rounded-full" />
          <Skeleton animationType="none" className="h-10 w-32 rounded-full" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {memoryCardSkeletonKeys.map((key) => (
            <div className="card-soft flex flex-col gap-0 overflow-hidden p-0" key={key}>
              <Skeleton animationType="none" className="aspect-4/3 w-full rounded-none" />
              <div className="flex flex-col gap-2 p-4">
                <Skeleton animationType="none" className="h-4 w-3/5 rounded-lg" />
                <Skeleton animationType="none" className="h-3 w-2/5 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
