import { cn } from '../lib/utils'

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

interface BrandStyle {
  label: string
  dot: string
  chip: string
}

const BRAND_STYLES: Record<string, BrandStyle> = {
  alipay: {
    label: '支付宝',
    dot: 'bg-sky-500',
    chip: 'border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  wxpay: {
    label: '微信支付',
    dot: 'bg-emerald-500',
    chip: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  wechat: {
    label: '微信支付',
    dot: 'bg-emerald-500',
    chip: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  qqpay: {
    label: 'QQ 钱包',
    dot: 'bg-cyan-500',
    chip: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
  },
  stripe: {
    label: 'Stripe',
    dot: 'bg-[#635BFF]',
    chip: 'border-[#635BFF]/30 bg-[#635BFF]/10 text-[#4f46e5] dark:text-[#a5a1ff]',
  },
  creem: {
    label: 'Creem',
    dot: 'bg-amber-500',
    chip: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  waffo: {
    label: 'Waffo',
    dot: 'bg-blue-500',
    chip: 'border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  },
  waffo_pancake: {
    label: 'Waffo Pancake',
    dot: 'bg-orange-500',
    chip: 'border-orange-500/25 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  },
  epay: {
    label: '易支付',
    dot: 'bg-violet-500',
    chip: 'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  balance: {
    label: '余额',
    dot: 'bg-slate-500',
    chip: 'border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  },
}

const FALLBACK_STYLE: BrandStyle = {
  label: '',
  dot: 'bg-zinc-400',
  chip: 'border-border bg-muted/40 text-muted-foreground',
}

export function paymentBrand(key: string): BrandStyle {
  const k = (key || '').toLowerCase().trim()
  const s = BRAND_STYLES[k]
  if (s) return s
  return { ...FALLBACK_STYLE, label: key || '未知' }
}

/** 支付方式徽章（支付宝/微信/Stripe 等品牌色） */
export function PaymentMethodChip({ method, className }: { method: string; className?: string }) {
  const s = paymentBrand(method)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        s.chip,
        className
      )}
      title={method ? `payment_method = ${method}` : '未记录支付方式'}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', s.dot)} />
      {s.label}
    </span>
  )
}

/** 支付渠道（provider）文字 + 品牌色点 */
export function PaymentProviderLabel({ provider, className }: { provider: string; className?: string }) {
  const s = paymentBrand(provider)
  return (
    <span
      className={cn('inline-flex items-center gap-1.5 text-[11px] text-muted-foreground', className)}
      title={provider ? `payment_provider = ${provider}` : '未记录支付渠道'}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0 opacity-70', s.dot)} />
      {provider ? s.label : '未知渠道'}
    </span>
  )
}

/** 到账耗时 / 滞留时长胶囊 */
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
    return (
      <span
        className={cn(
          'inline-flex items-center rounded px-1.5 py-px text-[10px] font-medium tabular-nums',
          fast
            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : slow
              ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
              : 'bg-muted text-muted-foreground'
        )}
        title="从下单到支付完成的耗时"
      >
        {fmtDuration(completionSeconds)}到账
      </span>
    )
  }
  if (bucket === 'pending' && createTime > 0) {
    const age = Math.floor(Date.now() / 1000) - createTime
    if (age < 1800) return null
    return (
      <span
        className="inline-flex items-center rounded px-1.5 py-px text-[10px] font-medium tabular-nums bg-amber-500/10 text-amber-700 dark:text-amber-300"
        title="订单创建至今仍未完成"
      >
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
