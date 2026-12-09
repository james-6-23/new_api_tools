import * as React from "react"
import { cn } from "../../lib/utils"

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-muted/80", className)}
      {...props}
    />
  )
}

export function TableSkeleton({
  rows = 6,
  columns = 5,
}: {
  rows?: number
  columns?: number
}) {
  return (
    <div className="w-full rounded-lg border border-border bg-card overflow-hidden">
      <div className="border-b border-border bg-muted/40 px-4 py-3 flex items-center gap-4">
        {Array.from({ length: columns }).map((_, idx) => (
          <Skeleton key={idx} className="h-3.5 flex-1 max-w-[140px]" />
        ))}
      </div>
      <div className="divide-y divide-border/70">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div key={rIdx} className="px-4 py-3 flex items-center gap-4">
            {Array.from({ length: columns }).map((__, cIdx) => (
              <Skeleton
                key={cIdx}
                className={cn(
                  "h-4 flex-1",
                  cIdx === 0 ? "max-w-[160px]" : "max-w-[120px]"
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
