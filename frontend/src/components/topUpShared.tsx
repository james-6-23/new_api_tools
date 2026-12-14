import {
  CheckCircle2,
  Clock3,
  HelpCircle,
  Hourglass,
  Timer,
  TimerOff,
  XCircle,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../lib/utils'
import { NetworkTag, parsePaymentMethod } from './paymentIcons'

/** 订单状态归一后的中文标签 */
export function topUpStatusLabel(status: string) {
  if (status === 'success') return '成功'
  if (status === 'pending') return '待处理'
  if (status === 'failed') return '失败'
  if (status === 'expired') return '已过期'
  if (status === 'unknown') return '未知'
  return status || '-'
}

export function topUpStatusVariant(status: string): 'success' | 'warning' | 'destructive' | 'outline' {
  if (status === 'success') return 'success'
  if (status === 'pending') return 'warning'
  if (status === 'failed') return 'destructive'
  return 'outline'
}

export const fmtCNY = (n: number) =>
  `¥${(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const fmtUSD = (n: number) =>
  `$${(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function fmtDuration(secs: number) {
  if (!secs || secs <= 0) return '-'
  if (secs < 60) return `${Math.round(secs)} 秒`
  if (secs < 3600) return `${(secs / 60).toFixed(1)} 分钟`
  if (secs < 86400) return `${(secs / 3600).toFixed(1)} 小时`
  return `${(secs / 86400).toFixed(1)} 天`
}

export function fmtDateTime(ts: number, withSeconds = false) {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
  })
}

/** 相对时间：3 分钟前 / 2 小时前 / 5 天前 */
export function fmtRelative(ts: number) {
  if (!ts) return '-'
  const diff = Math.floor(Date.now() / 1000) - ts
  if (diff < 60) return '刚刚'
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} 天前`
  return fmtDateTime(ts)
}

/** 支付方式徽章：品牌图标 + 名称；加密货币显示币种 + 网络 */
export function PaymentMethodChip({
  method,
  className,
  onClick,
  active,
}: {
  method: string
  className?: string
  /** 传入后渲染为按钮（列表中点击即按此方式筛选） */
  onClick?: () => void
  active?: boolean
}) {
  const info = parsePaymentMethod(method)
  const content = (
    <>
      <info.Icon className="h-4 w-4" />
      <span className="font-semibold">{info.label}</span>
      {info.network && <NetworkTag network={info.network} className="-mr-0.5" />}
    </>
  )
  const cls = cn(
    'inline-flex items-center gap-1.5 rounded-md border py-0.5 pl-1 pr-1.5 text-[11px] leading-4 whitespace-nowrap',
    info.chip,
    onClick && 'transition-[box-shadow,filter] hover:brightness-[1.04] hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    active && 'ring-1 ring-primary/50',
    className
  )
  const title = `${info.description}${info.raw ? `\npayment_method = ${info.raw}` : ''}${onClick ? '\n点击按此支付方式筛选' : ''}`
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls} title={title}>
        {content}
      </button>
    )
  }
  return (
    <span className={cls} title={title}>
      {content}
    </span>
  )
}

/** 支付渠道（provider）：小图标 + 名称 */
export function PaymentProviderLabel({ provider, className }: { provider: string; className?: string }) {
  const info = parsePaymentMethod(provider)
  return (
    <span
      className={cn('inline-flex items-center gap-1 text-[11px] text-muted-foreground whitespace-nowrap', className)}
      title={provider ? `payment_provider = ${provider}` : '未记录支付渠道'}
    >
      {provider ? (
        <>
          <span className="text-muted-foreground/60">via</span>
          <info.Icon className="h-3 w-3 opacity-90" />
          {info.label}
        </>
      ) : (
        <span className="text-muted-foreground/60">未知渠道</span>
      )}
    </span>
  )
}

const STATUS_STYLES: Record<string, { icon: LucideIcon; cls: string; dot: string }> = {
  success: {
    icon: CheckCircle2,
    cls: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  pending: {
    icon: Clock3,
    cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  failed: {
    icon: XCircle,
    cls: 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  expired: {
    icon: TimerOff,
    cls: 'border-zinc-500/25 bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
    dot: 'bg-zinc-400',
  },
  unknown: {
    icon: HelpCircle,
    cls: 'border-border bg-muted/50 text-muted-foreground',
    dot: 'bg-zinc-400',
  },
}

/** 状态圆点色（筛选条等处使用） */
export function topUpStatusDot(status: string) {
  return (STATUS_STYLES[status] || STATUS_STYLES.unknown).dot
}

/** 订单状态徽章：图标 + 文案 */
export function TopUpStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = STATUS_STYLES[status] || STATUS_STYLES.unknown
  const Icon = s.icon
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border py-0.5 pl-1.5 pr-2 text-[11px] font-medium leading-4 whitespace-nowrap',
        s.cls,
        className
      )}
    >
      <Icon className="h-3 w-3" />
      {topUpStatusLabel(status)}
    </span>
  )
}

/** 到账耗时 / 滞留时长 */
export function CompletionChip({
  bucket,
  completionSeconds,
  createTime,
}: {
  bucket: string
  completionSeconds: number
  createTime: number
}) {
  if (bucket === 'success' && completionSeconds > 0) {
    const fast = completionSeconds <= 60
    const slow = completionSeconds > 600
    const Icon = fast ? Zap : Timer
    return (
      <span
        className={cn(
          'inline-flex items-center gap-0.5 text-[10.5px] tabular-nums whitespace-nowrap',
          fast
            ? 'text-emerald-600 dark:text-emerald-400'
            : slow
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-muted-foreground'
        )}
        title="从下单到支付完成的耗时"
      >
        <Icon className="h-3 w-3" />
        {fmtDuration(completionSeconds)}到账
      </span>
    )
  }
  if (bucket === 'pending' && createTime > 0) {
    const age = Math.floor(Date.now() / 1000) - createTime
    if (age < 1800) return null
    return (
      <span
        className="inline-flex items-center gap-0.5 text-[10.5px] font-medium tabular-nums whitespace-nowrap text-amber-600 dark:text-amber-400"
        title="订单创建至今仍未完成"
      >
        <Hourglass className="h-3 w-3" />
        滞留 {fmtDuration(age)}
      </span>
    )
  }
  return null
}

/** YYYY-MM-DD（本地时区） */
export function toDateInput(d: Date) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export type DatePreset = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'lastMonth'

export const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'yesterday', label: '昨日' },
  { id: '7d', label: '近 7 天' },
  { id: '30d', label: '近 30 天' },
  { id: 'month', label: '本月' },
  { id: 'lastMonth', label: '上月' },
]

export function resolveDatePreset(preset: DatePreset): { start: string; end: string } {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  switch (preset) {
    case 'today':
      return { start: toDateInput(today), end: toDateInput(today) }
    case 'yesterday': {
      const y = new Date(today)
      y.setDate(y.getDate() - 1)
      return { start: toDateInput(y), end: toDateInput(y) }
    }
    case '7d': {
      const s = new Date(today)
      s.setDate(s.getDate() - 6)
      return { start: toDateInput(s), end: toDateInput(today) }
    }
    case '30d': {
      const s = new Date(today)
      s.setDate(s.getDate() - 29)
      return { start: toDateInput(s), end: toDateInput(today) }
    }
    case 'month':
      return { start: toDateInput(new Date(today.getFullYear(), today.getMonth(), 1)), end: toDateInput(today) }
    case 'lastMonth': {
      const s = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const e = new Date(today.getFullYear(), today.getMonth(), 0)
      return { start: toDateInput(s), end: toDateInput(e) }
    }
  }
}

export function matchDatePreset(start: string, end: string): DatePreset | null {
  if (!start || !end) return null
  for (const p of DATE_PRESETS) {
    const r = resolveDatePreset(p.id)
    if (r.start === start && r.end === end) return p.id
  }
  return null
}

export async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text)
    return
  }
  const textArea = document.createElement('textarea')
  textArea.value = text
  textArea.style.position = 'fixed'
  textArea.style.left = '-9999px'
  document.body.appendChild(textArea)
  textArea.select()
  document.execCommand('copy')
  document.body.removeChild(textArea)
}
