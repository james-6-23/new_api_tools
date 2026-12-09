import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  ClipboardCopy,
  Copy,
  Globe,
  Hand,
  History,
  Loader2,
  ReceiptText,
  Server,
  Sparkles,
  User as UserIcon,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from './ui/sheet'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Skeleton } from './ui/skeleton'
import { cn } from '../lib/utils'
import {
  CompletionChip,
  PaymentMethodChip,
  PaymentProviderLabel,
  copyText,
  fmtCNY,
  fmtDateTime,
  fmtDuration,
  fmtRelative,
  fmtUSD,
  topUpStatusLabel,
  topUpStatusVariant,
} from './topUpShared'

export interface TopUpRecordLite {
  id: number
  user_id: number
  username: string | null
  amount: number
  money: number
  credited_usd?: number
  trade_no: string
  payment_method: string
  payment_provider: string
  create_time: number
  complete_time: number
  status: string
  status_bucket: string
  completion_seconds: number
  anomaly_reasons?: string[]
}

interface DetailUser {
  id: number
  username: string
  display_name: string
  group: string
  email: string
  role: number
  status: number
  quota_usd: number
  used_quota_usd: number
  inviter_id: number
  created_at: number
  last_login_at: number
  exists: boolean
}

interface DetailUserStats {
  total_orders: number
  success_orders: number
  success_money: number
  pending_orders: number
  first_success_time: number
  last_success_time: number
  is_first_payment: boolean
  success_seq: number
}

interface CallbackLog {
  id: number
  created_at: number
  content: string
  ip: string
  kind: 'topup' | 'manual' | 'redemption' | 'subscription' | 'other'
  caller_ip?: string
  node_name?: string
  server_ip?: string
  payment_method?: string
  callback_via?: string
  version?: string
  offset_seconds: number
  best_match: boolean
}

interface TopUpDetailData {
  record: TopUpRecordLite
  user: DetailUser
  user_stats: DetailUserStats
  callback_logs: CallbackLog[]
  recent_orders: TopUpRecordLite[]
  manual_completed: boolean
}

interface Props {
  topUpId: number | null
  /** 列表里的行数据，用于抽屉打开瞬间先渲染头部，避免空白闪烁 */
  preview?: TopUpRecordLite | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onFilterUser?: (userId: number) => void
  onOpenOrder?: (record: TopUpRecordLite) => void
}

const LOG_KIND_META: Record<CallbackLog['kind'], { label: string; className: string }> = {
  topup: { label: '在线充值入账', className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
  manual: { label: '管理员补单', className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300' },
  redemption: { label: '兑换码', className: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
  subscription: { label: '订阅', className: 'bg-violet-500/10 text-violet-700 dark:text-violet-300' },
  other: { label: '其他', className: 'bg-muted text-muted-foreground' },
}

function fmtOffset(secs: number) {
  const sign = secs >= 0 ? '+' : '-'
  const abs = Math.abs(secs)
  if (abs < 60) return `${sign}${abs}s`
  if (abs < 3600) return `${sign}${Math.round(abs / 60)}m`
  return `${sign}${(abs / 3600).toFixed(1)}h`
}

export function TopUpDetailSheet({ topUpId, preview, open, onOpenChange, onFilterUser, onOpenOrder }: Props) {
  const { token } = useAuth()
  const { inspectUser, inspectIP } = useInspector()
  const { showToast } = useToast()
  const apiUrl = import.meta.env.VITE_API_URL || ''

  const [data, setData] = useState<TopUpDetailData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(
    async (id: number) => {
      setLoading(true)
      setError('')
      try {
        const res = await fetch(`${apiUrl}/api/top-ups/${id}/detail`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        const json = await res.json()
        if (json.success) {
          setData(json.data)
        } else {
          setData(null)
          setError(json.error?.message || '加载订单详情失败')
        }
      } catch {
        setData(null)
        setError('网络错误，加载订单详情失败')
      } finally {
        setLoading(false)
      }
    },
    [apiUrl, token]
  )

  useEffect(() => {
    if (open && topUpId) {
      setData(null)
      void load(topUpId)
    }
  }, [open, topUpId, load])

  const record: TopUpRecordLite | null = data?.record || preview || null
  const bucket = record ? record.status_bucket || record.status : ''
  const credited = record ? (record.credited_usd ?? record.amount) : 0
  const bestLog = data?.callback_logs.find((l) => l.best_match)

  const handleCopy = async (text: string, label: string) => {
    try {
      await copyText(text)
      showToast('success', `${label}已复制`)
    } catch {
      showToast('error', '复制失败')
    }
  }

  const buildSupportSummary = () => {
    if (!record) return ''
    const lines = [
      `订单 #${record.id}  ${topUpStatusLabel(bucket)}`,
      `交易号：${record.trade_no || '-'}`,
      `用户：${record.username || data?.user.username || '-'} (ID ${record.user_id})`,
      `实付：${fmtCNY(record.money)}  入账：${fmtUSD(credited)}`,
      `渠道：${record.payment_provider || '-'} / ${record.payment_method || '-'}`,
      `创建：${fmtDateTime(record.create_time, true)}`,
      `完成：${record.complete_time ? fmtDateTime(record.complete_time, true) : '未完成'}`,
    ]
    if (bestLog) {
      lines.push(
        `入账日志：${fmtDateTime(bestLog.created_at, true)}  回调 IP ${bestLog.caller_ip || bestLog.ip || '-'}${data?.manual_completed ? '（管理员补单）' : ''}`
      )
    }
    if (record.anomaly_reasons?.length) lines.push(`异常：${record.anomaly_reasons.join('、')}`)
    return lines.join('\n')
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="sm:max-w-[620px] w-full p-0 gap-0 overflow-hidden">
        <SheetHeader className="pr-12">
          <SheetTitle className="flex items-center gap-2 flex-wrap">
            <ReceiptText className="h-4 w-4 text-muted-foreground" />
            <span>订单详情</span>
            {record && (
              <>
                <span className="font-mono text-sm text-muted-foreground tabular-nums">#{record.id}</span>
                <Badge variant={topUpStatusVariant(bucket)}>{topUpStatusLabel(bucket)}</Badge>
                {data?.user_stats.is_first_payment && (
                  <Badge variant="default" className="gap-1">
                    <Sparkles className="h-3 w-3" />
                    首充
                  </Badge>
                )}
                {data?.manual_completed && (
                  <Badge variant="warning" className="gap-1">
                    <Hand className="h-3 w-3" />
                    人工补单
                  </Badge>
                )}
              </>
            )}
          </SheetTitle>
          <SheetDescription>
            订单信息 · 下单用户画像 · logs 入账回调溯源（只读，不修改 NewAPI 数据）
          </SheetDescription>
        </SheetHeader>

        <SheetBody className="space-y-4">
          {!record && loading && <Skeleton className="h-40 w-full" />}
          {error && !record && (
            <div className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-4 text-xs text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {record && (
            <>
              {/* 金额卡 */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-card p-3.5">
                  <div className="text-[11px] text-muted-foreground">用户实付</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{fmtCNY(record.money)}</div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <PaymentMethodChip method={record.payment_method} />
                    <PaymentProviderLabel provider={record.payment_provider} />
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3.5">
                  <div className="text-[11px] text-muted-foreground">实际入账额度</div>
                  <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
                    {fmtUSD(credited)}
                  </div>
                  <div className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                    {credited > 0 && record.money > 0 ? `折合 ¥${(record.money / credited).toFixed(2)} / $1` : '—'}
                    {record.credited_usd !== undefined && record.credited_usd !== record.amount && (
                      <span className="ml-1.5" title="top_ups.amount 原始值">（原始 amount {record.amount}）</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 交易号 */}
              <div className="rounded-lg border border-border bg-card px-3.5 py-2.5 flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground shrink-0">交易号</span>
                <span className="font-mono text-xs truncate flex-1" title={record.trade_no}>
                  {record.trade_no || '（空）'}
                </span>
                {record.trade_no && (
                  <button
                    type="button"
                    onClick={() => handleCopy(record.trade_no, '交易号')}
                    className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
                    title="复制交易号"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {record.anomaly_reasons && record.anomaly_reasons.length > 0 && (
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                  <div className="flex flex-wrap gap-1">
                    {record.anomaly_reasons.map((r) => (
                      <Badge key={r} variant="warning" className="font-normal">
                        {r}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* 生命周期时间轴 */}
              <Section icon={Clock} title="订单生命周期">
                <ol className="relative ml-1.5 border-l border-border space-y-3 py-1">
                  <TimelineItem
                    dotClass="bg-sky-500"
                    title="创建订单"
                    time={record.create_time}
                    hint={fmtRelative(record.create_time)}
                  />
                  {bestLog && (
                    <TimelineItem
                      dotClass={bestLog.kind === 'manual' ? 'bg-amber-500' : 'bg-violet-500'}
                      title={bestLog.kind === 'manual' ? '管理员补单入账' : '支付回调入账'}
                      time={bestLog.created_at}
                      hint={`回调 IP ${bestLog.caller_ip || bestLog.ip || '-'}${bestLog.node_name ? ` · 节点 ${bestLog.node_name}` : ''}`}
                    />
                  )}
                  {record.complete_time > 0 ? (
                    <TimelineItem
                      dotClass="bg-emerald-500"
                      title="订单完成"
                      time={record.complete_time}
                      hint={`耗时 ${fmtDuration(record.completion_seconds)}`}
                    />
                  ) : (
                    <li className="ml-4">
                      <span className="absolute -left-[5px] mt-1 h-2.5 w-2.5 rounded-full border-2 border-dashed border-amber-500 bg-card" />
                      <div className="text-xs font-medium text-amber-700 dark:text-amber-300">尚未完成</div>
                      <div className="mt-0.5">
                        <CompletionChip bucket={bucket} completionSeconds={0} createTime={record.create_time} />
                      </div>
                    </li>
                  )}
                </ol>
              </Section>

              {/* 用户画像 */}
              <Section
                icon={UserIcon}
                title="下单用户"
                action={
                  <div className="flex items-center gap-1.5">
                    {onFilterUser && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          onFilterUser(record.user_id)
                          onOpenChange(false)
                        }}
                      >
                        只看该用户
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs gap-1"
                      onClick={() => inspectUser(record.user_id, record.username || data?.user.username || undefined)}
                    >
                      用户详情
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                  </div>
                }
              >
                {loading && !data ? (
                  <Skeleton className="h-24 w-full" />
                ) : data ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold">
                        {data.user.display_name || data.user.username || `用户 #${record.user_id}`}
                      </span>
                      {data.user.display_name && data.user.username && (
                        <span className="text-xs text-muted-foreground">@{data.user.username}</span>
                      )}
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">ID {record.user_id}</span>
                      {data.user.group && <Badge variant="outline">{data.user.group}</Badge>}
                      {!data.user.exists && <Badge variant="destructive">用户不存在</Badge>}
                      {data.user.exists && data.user.status !== 1 && <Badge variant="destructive">已禁用</Badge>}
                      {data.user.inviter_id > 0 && (
                        <Badge variant="secondary" title={`邀请人 ID ${data.user.inviter_id}`}>
                          被邀请
                        </Badge>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <MiniStat label="当前余额" value={fmtUSD(data.user.quota_usd)} />
                      <MiniStat label="已用额度" value={fmtUSD(data.user.used_quota_usd)} />
                      <MiniStat
                        label="累计成功充值"
                        value={fmtCNY(data.user_stats.success_money)}
                        sub={`${data.user_stats.success_orders} / ${data.user_stats.total_orders} 笔`}
                      />
                      <MiniStat
                        label="本单序号"
                        value={data.user_stats.success_seq > 0 ? `第 ${data.user_stats.success_seq} 笔` : '-'}
                        sub={data.user_stats.pending_orders > 0 ? `${data.user_stats.pending_orders} 笔待支付` : undefined}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                      <span>注册：{data.user.created_at ? fmtDateTime(data.user.created_at) : '-'}</span>
                      <span>首充：{data.user_stats.first_success_time ? fmtDateTime(data.user_stats.first_success_time) : '-'}</span>
                      <span>最近登录：{data.user.last_login_at ? fmtRelative(data.user.last_login_at) : '-'}</span>
                      {data.user.email && <span className="sm:col-span-3">邮箱：{data.user.email}</span>}
                    </div>
                  </div>
                ) : null}
              </Section>

              {/* 入账回调日志 */}
              <Section icon={Server} title="入账日志溯源" hint="logs.type = 1，按用户 + 时间窗口匹配">
                {loading && !data ? (
                  <Skeleton className="h-20 w-full" />
                ) : !data || data.callback_logs.length === 0 ? (
                  <div className="text-xs text-muted-foreground py-3 text-center">
                    {bucket === 'success'
                      ? '时间窗口内未找到入账日志（日志可能已被清理）'
                      : '订单未完成，暂无入账日志'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {data.callback_logs.map((log) => {
                      const meta = LOG_KIND_META[log.kind] || LOG_KIND_META.other
                      const ip = log.caller_ip || log.ip
                      return (
                        <div
                          key={log.id}
                          className={cn(
                            'rounded-md border px-3 py-2 text-xs',
                            log.best_match ? 'border-primary/40 bg-primary/5' : 'border-border bg-card'
                          )}
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={cn('rounded px-1.5 py-px text-[10px] font-medium', meta.className)}>
                              {meta.label}
                            </span>
                            {log.best_match && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-primary">
                                <CheckCircle2 className="h-3 w-3" />
                                最佳匹配
                              </span>
                            )}
                            <span className="text-muted-foreground tabular-nums">{fmtDateTime(log.created_at, true)}</span>
                            <span className="text-muted-foreground/70 font-mono tabular-nums">{fmtOffset(log.offset_seconds)}</span>
                            {ip && (
                              <button
                                type="button"
                                onClick={() => inspectIP(ip)}
                                className="ml-auto inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground hover:text-primary"
                                title="查看 IP 详情"
                              >
                                <Globe className="h-3 w-3" />
                                {ip}
                              </button>
                            )}
                          </div>
                          <div className="mt-1 text-foreground/90 break-all">{log.content}</div>
                          {(log.node_name || log.server_ip || log.callback_via || log.version) && (
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground font-mono">
                              {log.node_name && <span>node={log.node_name}</span>}
                              {log.server_ip && <span>server={log.server_ip}</span>}
                              {log.callback_via && <span>via={log.callback_via}</span>}
                              {log.version && <span>ver={log.version}</span>}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </Section>

              {/* 最近订单 */}
              {data && data.recent_orders.length > 0 && (
                <Section icon={History} title="该用户最近订单">
                  <div className="divide-y divide-border rounded-md border border-border bg-card">
                    {data.recent_orders.map((o) => {
                      const b = o.status_bucket || o.status
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => onOpenOrder?.(o)}
                          className="w-full flex items-center gap-2 px-3 py-2 text-xs text-left hover:bg-muted/50 transition-colors"
                        >
                          <span className="font-mono text-muted-foreground tabular-nums w-14">#{o.id}</span>
                          <Badge variant={topUpStatusVariant(b)} className="w-14 justify-center">
                            {topUpStatusLabel(b)}
                          </Badge>
                          <PaymentMethodChip method={o.payment_method} />
                          <span className="ml-auto font-mono font-medium tabular-nums">{fmtCNY(o.money)}</span>
                          <span className="w-24 text-right text-muted-foreground tabular-nums">{fmtRelative(o.create_time)}</span>
                        </button>
                      )
                    })}
                  </div>
                </Section>
              )}
            </>
          )}
        </SheetBody>

        {record && (
          <SheetFooter>
            <span className="text-[11px] text-muted-foreground">
              {loading ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  加载中
                </span>
              ) : (
                `创建于 ${fmtDateTime(record.create_time, true)}`
              )}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => handleCopy(buildSupportSummary(), '查单摘要')}
            >
              <ClipboardCopy className="h-3.5 w-3.5" />
              复制查单摘要
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}

function Section({
  icon: Icon,
  title,
  hint,
  action,
  children,
}: {
  icon: React.ElementType
  title: string
  hint?: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className="rounded-lg border border-border bg-card/60 p-3.5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <h4 className="text-xs font-semibold text-foreground">{title}</h4>
          {hint && <span className="text-[10px] text-muted-foreground truncate">{hint}</span>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function TimelineItem({ dotClass, title, time, hint }: { dotClass: string; title: string; time: number; hint?: string }) {
  return (
    <li className="ml-4">
      <span className={cn('absolute -left-[5px] mt-1 h-2.5 w-2.5 rounded-full ring-4 ring-card', dotClass)} />
      <div className="flex items-baseline gap-2 flex-wrap">
        <span className="text-xs font-medium text-foreground">{title}</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">{fmtDateTime(time, true)}</span>
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </li>
  )
}

function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-md border border-border bg-muted/20 px-2.5 py-2">
      <div className="text-[10px] text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[10px] text-muted-foreground tabular-nums">{sub}</div>}
    </div>
  )
}
