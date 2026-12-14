import React from 'react'
import { Card } from './ui/card'
import { cn } from '../lib/utils'

interface StatCardProps {
  title: string
  value: number | string
  rawValue?: number
  subValue?: string
  icon: React.ElementType
  color?: string
  variant?: 'default' | 'compact'
  customLabel?: string
  className?: string
  onClick?: () => void
}

/** 色调只用于图标底色，卡片本身保持中性，避免花哨的渐变/光晕 */
const TONES = {
  indigo: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-400/10 dark:text-indigo-300',
  violet: 'bg-violet-500/10 text-violet-600 dark:bg-violet-400/10 dark:text-violet-300',
  sky: 'bg-sky-500/10 text-sky-600 dark:bg-sky-400/10 dark:text-sky-300',
  emerald: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300',
  amber: 'bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300',
  rose: 'bg-rose-500/10 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300',
  slate: 'bg-muted text-muted-foreground',
} as const

type Tone = keyof typeof TONES

const COLOR_ALIAS: Record<string, Tone> = {
  blue: 'indigo',
  indigo: 'indigo',
  purple: 'violet',
  violet: 'violet',
  pink: 'violet',
  cyan: 'sky',
  sky: 'sky',
  teal: 'emerald',
  green: 'emerald',
  emerald: 'emerald',
  amber: 'amber',
  yellow: 'amber',
  orange: 'amber',
  red: 'rose',
  rose: 'rose',
  gray: 'slate',
  grey: 'slate',
  slate: 'slate',
}

const AUTO_PALETTE: Tone[] = ['indigo', 'sky', 'violet', 'emerald', 'amber']

function resolveTone(color: string | undefined, title: string): string {
  if (color && COLOR_ALIAS[color]) {
    return TONES[COLOR_ALIAS[color]]
  }
  let hash = 0
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0
  }
  return TONES[AUTO_PALETTE[hash % AUTO_PALETTE.length]]
}

export function StatCard({
  title,
  value,
  rawValue,
  subValue,
  icon: Icon,
  color,
  variant = 'default',
  customLabel,
  className,
  onClick,
}: StatCardProps) {
  const label = customLabel || title
  const iconTone = resolveTone(color, label)
  const formattedValue = typeof value === 'number' ? value.toLocaleString('zh-CN') : value
  const valueTitle =
    rawValue !== undefined ? rawValue.toLocaleString('zh-CN') : String(formattedValue)

  const interactiveProps = onClick
    ? {
        role: 'button' as const,
        tabIndex: 0,
        onClick,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onClick()
          }
        },
      }
    : {}

  const cardClass = cn(
    'group relative overflow-hidden transition-[border-color,box-shadow,background-color] duration-200',
    onClick &&
      'cursor-pointer hover:border-foreground/20 dark:hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    className
  )

  const iconBox = (size: 'sm' | 'md') => (
    <div
      className={cn(
        'flex items-center justify-center shrink-0 rounded-lg',
        size === 'sm' ? 'h-8 w-8' : 'h-9 w-9',
        iconTone
      )}
    >
      <Icon className="h-4 w-4" strokeWidth={2} />
    </div>
  )

  if (variant === 'compact') {
    return (
      <Card className={cardClass} {...interactiveProps}>
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-muted-foreground truncate">{label}</p>
            <div
              className="text-xl font-semibold leading-tight tracking-tight tabular-nums text-foreground truncate"
              title={valueTitle}
            >
              {formattedValue}
            </div>
            {subValue && (
              <p className="text-[11px] text-muted-foreground truncate tabular-nums" title={subValue}>
                {subValue}
              </p>
            )}
          </div>
          {iconBox('sm')}
        </div>
      </Card>
    )
  }

  return (
    <Card className={cardClass} {...interactiveProps}>
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2.5">
          <p className="text-xs font-medium text-muted-foreground truncate">{title}</p>
          {iconBox('md')}
        </div>
        <div
          className="mt-2 text-2xl font-semibold leading-tight tracking-tight tabular-nums text-foreground"
          title={valueTitle}
        >
          {formattedValue}
        </div>
        {subValue && (
          <p className="mt-1 text-xs text-muted-foreground truncate tabular-nums" title={subValue}>
            {subValue}
          </p>
        )}
      </div>
    </Card>
  )
}
