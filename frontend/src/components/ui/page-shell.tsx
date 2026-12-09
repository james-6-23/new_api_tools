import React from 'react'
import { Rows3, Rows4, Inbox, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useTheme } from '../../contexts/ThemeContext'
import { Button } from './button'
import { Select } from './select'

interface PageHeaderProps {
  title: string
  description?: string
  badge?: React.ReactNode
  actions?: React.ReactNode
  className?: string
}

export function PageHeader({ title, description, badge, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1.5', className)}>
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="h-5 w-1 rounded-full bg-gradient-to-b from-indigo-500 via-primary to-violet-500 shadow-[0_0_10px_rgba(99,102,241,0.4)] shrink-0" />
          <h1 className="text-xl sm:text-[22px] font-bold tracking-tight text-foreground">
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          <p className="text-xs sm:text-[13px] text-muted-foreground mt-1.5 pl-3.5">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {actions}
        </div>
      )}
    </div>
  )
}

export function DensityToggle({ className }: { className?: string }) {
  const { tableDensity, setTableDensity } = useTheme()
  const isCompact = tableDensity === 'compact'

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => setTableDensity(isCompact ? 'comfortable' : 'compact')}
      className={cn('h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1.5', className)}
      title={isCompact ? '当前：紧凑行高（点击切换为舒适）' : '当前：舒适行高（点击切换为紧凑）'}
    >
      {isCompact ? <Rows4 className="h-3.5 w-3.5" /> : <Rows3 className="h-3.5 w-3.5" />}
      <span className="hidden sm:inline">{isCompact ? '紧凑' : '舒适'}</span>
    </Button>
  )
}

interface FilterToolbarProps {
  children: React.ReactNode
  rightSlot?: React.ReactNode
  showDensityToggle?: boolean
  className?: string
}

export function FilterToolbar({
  children,
  rightSlot,
  showDensityToggle = true,
  className,
}: FilterToolbarProps) {
  return (
    <div
      className={cn(
        'elevated-card flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-border/85 px-3.5 py-2.5',
        className
      )}
    >
      <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
        {children}
      </div>
      {(rightSlot || showDensityToggle) && (
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          {rightSlot}
          {showDensityToggle && <DensityToggle />}
        </div>
      )}
    </div>
  )
}

interface EmptyStateProps {
  icon?: React.ElementType
  title: string
  description?: string
  action?: React.ReactNode
  className?: string
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center py-12 px-4 text-center rounded-xl border border-dashed border-border bg-muted/25',
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/20 bg-gradient-to-br from-primary/15 to-violet-500/5 text-primary mb-3 shadow-sm">
        <Icon className="h-5 w-5" />
      </div>
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description && (
        <p className="text-xs text-muted-foreground mt-1 max-w-sm leading-relaxed">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

interface PaginationBarProps {
  page: number
  totalPages: number
  total?: number
  pageSize?: number
  pageSizeOptions?: number[]
  onPageChange: (nextPage: number) => void
  onPageSizeChange?: (nextSize: number) => void
  loading?: boolean
  className?: string
}

export function PaginationBar({
  page,
  totalPages,
  total,
  pageSize,
  pageSizeOptions = [20, 50, 100],
  onPageChange,
  onPageSizeChange,
  loading = false,
  className,
}: PaginationBarProps) {
  const safeTotalPages = Math.max(1, totalPages || 1)

  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 text-xs text-muted-foreground',
        className
      )}
    >
      <div className="flex items-center gap-2 tabular-nums">
        {total !== undefined && (
          <span>
            共 <strong className="font-semibold text-foreground">{total.toLocaleString('zh-CN')}</strong> 条
          </span>
        )}
        <span>
          第 <strong className="font-semibold text-foreground">{page}</strong> / {safeTotalPages} 页
        </span>
      </div>

      <div className="flex items-center gap-2">
        {onPageSizeChange && pageSize !== undefined && (
          <Select
            value={String(pageSize)}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-8 w-24 text-xs"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt} 条/页
              </option>
            ))}
          </Select>
        )}

        <div className="inline-flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs"
            disabled={loading || page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5 mr-0.5" />
            上一页
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs"
            disabled={loading || page >= safeTotalPages}
            onClick={() => onPageChange(Math.min(safeTotalPages, page + 1))}
          >
            下一页
            <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
          </Button>
        </div>
      </div>
    </div>
  )
}
