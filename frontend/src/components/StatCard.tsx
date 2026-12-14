import React from 'react'
import { Card, CardContent } from './ui/card'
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

interface JewelTone {
  topBar: string
  orb: string
  iconBox: string
  subBadge: string
  hoverBorder: string
}

const JEWEL_TONES: Record<string, JewelTone> = {
  indigo: {
    topBar: 'from-indigo-500/80 via-blue-500/60 to-transparent',
    orb: 'bg-indigo-500/15 dark:bg-indigo-400/15',
    iconBox:
      'bg-gradient-to-br from-indigo-500/15 to-blue-500/5 text-indigo-600 dark:text-indigo-300 border-indigo-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-none',
    subBadge:
      'bg-indigo-500/[0.08] text-indigo-700 dark:text-indigo-300 border-indigo-500/15',
    hoverBorder: 'hover:border-indigo-500/40',
  },
  violet: {
    topBar: 'from-violet-500/80 via-purple-500/60 to-transparent',
    orb: 'bg-violet-500/15 dark:bg-violet-400/15',
    iconBox:
      'bg-gradient-to-br from-violet-500/15 to-purple-500/5 text-violet-600 dark:text-violet-300 border-violet-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-none',
    subBadge:
      'bg-violet-500/[0.08] text-violet-700 dark:text-violet-300 border-violet-500/15',
    hoverBorder: 'hover:border-violet-500/40',
  },
  sky: {
    topBar: 'from-sky-500/80 via-cyan-500/60 to-transparent',
    orb: 'bg-sky-500/15 dark:bg-sky-400/15',
    iconBox:
      'bg-gradient-to-br from-sky-500/15 to-cyan-500/5 text-sky-600 dark:text-sky-300 border-sky-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-none',
    subBadge:
      'bg-sky-500/[0.08] text-sky-700 dark:text-sky-300 border-sky-500/15',
    hoverBorder: 'hover:border-sky-500/40',
  },
  emerald: {
    topBar: 'from-emerald-500/80 via-teal-500/60 to-transparent',
    orb: 'bg-emerald-500/15 dark:bg-emerald-400/15',
    iconBox:
      'bg-gradient-to-br from-emerald-500/15 to-teal-500/5 text-emerald-600 dark:text-emerald-300 border-emerald-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-none',
    subBadge:
      'bg-emerald-500/[0.08] text-emerald-700 dark:text-emerald-300 border-emerald-500/15',
    hoverBorder: 'hover:border-emerald-500/40',
  },
  amber: {
    topBar: 'from-amber-500/85 via-orange-500/60 to-transparent',
    orb: 'bg-amber-500/15 dark:bg-amber-400/15',
    iconBox:
      'bg-gradient-to-br from-amber-500/20 to-orange-500/5 text-amber-600 dark:text-amber-300 border-amber-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-none',
    subBadge:
      'bg-amber-500/[0.09] text-amber-700 dark:text-amber-300 border-amber-500/20',
    hoverBorder: 'hover:border-amber-500/40',
  },
  rose: {
    topBar: 'from-rose-500/85 via-red-500/60 to-transparent',
    orb: 'bg-rose-500/15 dark:bg-rose-400/15',
    iconBox:
      'bg-gradient-to-br from-rose-500/20 to-red-500/5 text-rose-600 dark:text-rose-300 border-rose-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] dark:shadow-none',
    subBadge:
      'bg-rose-500/[0.09] text-rose-700 dark:text-rose-300 border-rose-500/20',
    hoverBorder: 'hover:border-rose-500/40',
  },
}

const COLOR_ALIAS: Record<string, keyof typeof JEWEL_TONES> = {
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
}

const AUTO_PALETTE: (keyof typeof JEWEL_TONES)[] = ['indigo', 'sky', 'violet', 'emerald', 'amber']

function resolveTone(color: string | undefined, title: string): JewelTone {
  if (color && COLOR_ALIAS[color]) {
    return JEWEL_TONES[COLOR_ALIAS[color]]
  }
  let hash = 0
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0
  }
  return JEWEL_TONES[AUTO_PALETTE[hash % AUTO_PALETTE.length]]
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
  const tone = resolveTone(color, customLabel || title)
  const formattedValue = typeof value === 'number' ? value.toLocaleString('zh-CN') : value

  const interactiveClass = onClick
    ? cn(
        'cursor-pointer hover:-translate-y-[2px] active:translate-y-0 transition-all duration-200',
        tone.hoverBorder
      )
    : cn('transition-all duration-200', tone.hoverBorder)

  if (variant === 'compact') {
    return (
      <Card
        className={cn('group relative overflow-hidden', interactiveClass, className)}
        onClick={onClick}
      >
        <div className={cn('absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r opacity-75 group-hover:opacity-100 transition-opacity', tone.topBar)} />
        <div className={cn('pointer-events-none absolute -right-5 -top-5 h-16 w-16 rounded-full blur-2xl opacity-70 group-hover:opacity-100 transition-opacity', tone.orb)} />

        <CardContent className="p-4 flex items-center justify-between gap-3 relative z-10">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-muted-foreground truncate">
              {customLabel || title}
            </p>
            <div
              className="text-xl font-bold tracking-tight tabular-nums text-foreground truncate"
              title={rawValue !== undefined ? rawValue.toLocaleString('zh-CN') : String(formattedValue)}
            >
              {formattedValue}
            </div>
            {subValue && (
              <p className="text-[11px] text-muted-foreground truncate tabular-nums" title={subValue}>
                {subValue}
              </p>
            )}
          </div>
          <div className={cn('h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105', tone.iconBox)}>
            <Icon className="w-4 h-4" />
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card
      className={cn('group relative overflow-hidden', interactiveClass, className)}
      onClick={onClick}
    >
      <div className={cn('absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r opacity-75 group-hover:opacity-100 transition-opacity', tone.topBar)} />
      <div className={cn('pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full blur-2xl opacity-75 group-hover:opacity-100 transition-opacity', tone.orb)} />

      <CardContent className="p-4 sm:p-5 relative z-10">
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground truncate">{title}</p>
            <div
              className="text-2xl font-bold tracking-tight tabular-nums text-foreground"
              title={rawValue !== undefined ? rawValue.toLocaleString('zh-CN') : String(formattedValue)}
            >
              {formattedValue}
            </div>
          </div>
          <div className={cn('h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105', tone.iconBox)}>
            <Icon className="w-4 h-4" />
          </div>
        </div>

        {subValue && (
          <div className="mt-3 flex items-center">
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium truncate tabular-nums',
                tone.subBadge
              )}
            >
              {subValue}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
