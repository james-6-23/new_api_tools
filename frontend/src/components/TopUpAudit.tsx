import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Select } from './ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { FilterToolbar, EmptyState } from './ui/page-shell'
import { StatCard } from './StatCard'
import { cn } from '../lib/utils'
import { PaymentMethodChip, PaymentProviderLabel } from './topUpShared'

interface ProviderHealth {
  provider: string
  method: string
  total_count: number
  success_count: number
  pending_count: number
  failed_count: number
  expired_count: number
  unknown_count: number
  success_rate: number
  failure_rate: number
  expired_rate: number
  revenue: number
  avg_completion_secs: number
  p95_completion_secs: number
}

interface AuditSummary {
  total_anomalies: number
  overdue_pending: number
  pending_30m: number
  pending_2h: number
  pending_24h: number
  success_missing_complete: number
  complete_before_create: number
  invalid_money: number
  invalid_amount: number
  empty_trade_no: number
  unknown_status: number
  retried_pending?: number
  high_severity?: number
}

interface AnomalyRecord {
  id: number
  user_id: number
  username: string | null
  amount: number
  money: number
  trade_no: string
  payment_method: string
  payment_provider: string
  create_time: number
  complete_time: number
  status: string
  status_bucket: string
  completion_seconds: number
  anomaly_reasons?: string[]
  age_hours: number
  retried_success?: boolean
  severity?: 'high' | 'medium' | 'low'
}

interface AnomaliesResponse {
  days: number
  pending_hours: number
  summary: AuditSummary
  items: AnomalyRecord[]
}

interface Props {
  active: boolean
  /** 点击异常订单时打开订单详情抽屉 */
  onOpenOrder?: (record: AnomalyRecord) => void
}

type AnomalyCategory = 'all' | 'pending' | 'timing' | 'value' | 'high'

const TIMING_REASONS = ['完成早于创建']
const VALUE_REASONS = ['金额异常', '额度异常', '空交易号']

function matchCategory(row: AnomalyRecord, cat: AnomalyCategory) {
  const reasons = row.anomaly_reasons || []
  switch (cat) {
    case 'pending':
      return reasons.includes('超时待支付')
    case 'timing':
      return reasons.some((r) => TIMING_REASONS.includes(r))
    case 'value':
      return reasons.some((r) => VALUE_REASONS.includes(r))
    case 'high':
      return row.severity === 'high'
    default:
      return true
  }
}

const SEVERITY_META: Record<string, { label: string; className: string; rank: number }> = {
  high: { label: '高', className: 'bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/25', rank: 0 },
  medium: { label: '中', className: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25', rank: 1 },
  low: { label: '低', className: 'bg-muted text-muted-foreground border-border', rank: 2 },
}

const fmtMoney = (n: number) =>
  `¥${(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const fmtNum = (n: number) => (n || 0).toLocaleString('zh-CN')
const fmtPct = (n: number) => `${(n || 0).toFixed(2)}%`
const fmtTime = (ts: number) =>
  ts
    ? new Date(ts * 1000).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

function formatDuration(secs: number) {
  if (!secs) return '-'
  if (secs < 60) return `${secs.toFixed(0)} 秒`
  if (secs < 3600) return `${(secs / 60).toFixed(1)} 分钟`
  return `${(secs / 3600).toFixed(2)} 小时`
}

function statusLabel(status: string) {
  if (status === 'success') return '成功'
  if (status === 'pending') return '待处理'
  if (status === 'failed') return '失败'
  if (status === 'expired') return '已过期'
  if (status === 'unknown') return '未知'
  return status || '-'
}

function statusVariant(status: string): 'success' | 'warning' | 'destructive' | 'outline' {
  if (status === 'success') return 'success'
  if (status === 'pending') return 'warning'
  if (status === 'failed') return 'destructive'
  return 'outline'
}

export function TopUpAudit({ active, onOpenOrder }: Props) {
  const { token } = useAuth()
  const { inspectUser } = useInspector()
  const { showToast } = useToast()
  const apiUrl = import.meta.env.VITE_API_URL || ''
  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const [days, setDays] = useState(30)
  const [pendingHours, setPendingHours] = useState(2)
  const [providerHealth, setProviderHealth] = useState<ProviderHealth[]>([])
  const [anomalies, setAnomalies] = useState<AnomaliesResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [category, setCategory] = useState<AnomalyCategory>('all')
  const [hideRetried, setHideRetried] = useState(false)
  const initialLoadedRef = useRef(false)

  const safeFetch = useCallback(
    async <T,>(path: string): Promise<T | null> => {
      try {
        const res = await fetch(`${apiUrl}${path}`, { headers })
        const data = await res.json()
        if (!data.success) {
          console.warn(`fetch ${path} failed:`, data.error?.message)
          return null
        }
        return data.data as T
      } catch (error) {
        console.error(`fetch ${path} error:`, error)
        return null
      }
    },
    [apiUrl, headers]
  )

  const fetchProviderHealth = useCallback(async () => {
    const data = await safeFetch<ProviderHealth[]>(
      `/api/top-ups/analytics/provider-health?days=${days}`
    )
    if (data) setProviderHealth(data)
  }, [safeFetch, days])

  const fetchAnomalies = useCallback(async () => {
    const data = await safeFetch<AnomaliesResponse>(
      `/api/top-ups/analytics/anomalies?days=${days}&pending_hours=${pendingHours}&limit=50`
    )
    if (data) setAnomalies(data)
  }, [safeFetch, days, pendingHours])

  const fetchAll = useCallback(
    async (showDoneToast = false) => {
      setRefreshing(true)
      await Promise.all([fetchProviderHealth(), fetchAnomalies()])
      setRefreshing(false)
      if (showDoneToast) showToast('success', '审计数据已刷新')
    },
    [fetchProviderHealth, fetchAnomalies, showToast]
  )

  useEffect(() => {
    if (!active || initialLoadedRef.current) return
    initialLoadedRef.current = true
    setLoading(true)
    fetchAll().finally(() => setLoading(false))
  }, [active, fetchAll])

  useEffect(() => {
    if (initialLoadedRef.current) void fetchAll()
  }, [fetchAll])

  const summary = anomalies?.summary
  const toggleCategory = (cat: AnomalyCategory) => setCategory((prev) => (prev === cat ? 'all' : cat))
  const activeRing = (cat: AnomalyCategory) => category === cat && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60'

  const filteredItems = useMemo(() => {
    const items = (anomalies?.items || []).filter(
      (row) => matchCategory(row, category) && !(hideRetried && row.retried_success)
    )
    // 高优先级置顶，同级按创建时间倒序
    return [...items].sort((a, b) => {
      const ra = SEVERITY_META[a.severity || 'medium']?.rank ?? 1
      const rb = SEVERITY_META[b.severity || 'medium']?.rank ?? 1
      if (ra !== rb) return ra - rb
      return b.create_time - a.create_time
    })
  }, [anomalies, category, hideRetried])

  return (
    <div className="space-y-4">
      <FilterToolbar
        rightSlot={
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchAll(true)}
            disabled={refreshing || loading}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            刷新审计
          </Button>
        }
      >
        <Select
          value={days.toString()}
          onChange={(e) => setDays(parseInt(e.target.value, 10))}
          className="h-8 text-xs w-28"
        >
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
          <option value="90">近 90 天</option>
          <option value="365">近 1 年</option>
        </Select>

        <Select
          value={pendingHours.toString()}
          onChange={(e) => setPendingHours(parseInt(e.target.value, 10))}
          className="h-8 text-xs w-32"
        >
          <option value="1">超时 1 小时</option>
          <option value="2">超时 2 小时</option>
          <option value="6">超时 6 小时</option>
          <option value="24">超时 24 小时</option>
        </Select>
      </FilterToolbar>

      {loading && !anomalies ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            title="异常订单总数"
            value={summary?.total_anomalies || 0}
            subValue={`${fmtNum(summary?.high_severity || 0)} 笔高优先级 · ${fmtNum(summary?.unknown_status || 0)} 笔未知状态`}
            icon={AlertTriangle}
            color={(summary?.total_anomalies || 0) > 0 ? 'red' : 'emerald'}
            className={cn(activeRing('high'))}
            onClick={() => toggleCategory('high')}
          />
          <StatCard
            title="超时待支付"
            value={summary?.overdue_pending || 0}
            subValue={`${fmtNum(summary?.pending_24h || 0)} 笔滞留超 24h · ${fmtNum(summary?.retried_pending || 0)} 笔已重拍`}
            icon={Clock}
            color={(summary?.overdue_pending || 0) > 0 ? 'amber' : 'gray'}
            className={cn(activeRing('pending'))}
            onClick={() => toggleCategory('pending')}
          />
          <StatCard
            title="时序异常订单"
            value={summary?.complete_before_create || 0}
            subValue="完成时间早于创建时间"
            icon={Activity}
            color={(summary?.complete_before_create || 0) > 0 ? 'amber' : 'gray'}
            className={cn(activeRing('timing'))}
            onClick={() => toggleCategory('timing')}
          />
          <StatCard
            title="金额与单号异常"
            value={(summary?.invalid_money || 0) + (summary?.invalid_amount || 0) + (summary?.empty_trade_no || 0)}
            subValue={`${fmtNum(summary?.empty_trade_no || 0)} 笔缺失交易号`}
            icon={CreditCard}
            color={
              (summary?.invalid_money || 0) + (summary?.invalid_amount || 0) + (summary?.empty_trade_no || 0) > 0
                ? 'red'
                : 'gray'
            }
            className={cn(activeRing('value'))}
            onClick={() => toggleCategory('value')}
          />
        </div>
      )}

      <ProviderHealthTable data={providerHealth} loading={loading && providerHealth.length === 0} />
      <AnomalyTable
        data={filteredItems}
        totalLoaded={anomalies?.items?.length || 0}
        loading={loading && !anomalies}
        onInspectUser={inspectUser}
        onOpenOrder={onOpenOrder}
        category={category}
        onClearCategory={() => setCategory('all')}
        hideRetried={hideRetried}
        onToggleHideRetried={() => setHideRetried((v) => !v)}
      />
    </div>
  )
}

function ProviderHealthTable({
  data,
  loading,
}: {
  data: ProviderHealth[]
  loading: boolean
}) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-muted-foreground" />
          支付渠道健康度
        </CardTitle>
        <CardDescription>按支付渠道与方式统计转化成功率、失败过期率与回调耗时</CardDescription>
      </CardHeader>
      <CardContent className="p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={4} columns={6} />
          </div>
        ) : data.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ShieldCheck}
              title="暂无渠道健康度数据"
              description="选定时间范围内没有支付渠道记录"
              className="border-none bg-transparent py-6"
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>支付渠道</TableHead>
                <TableHead>支付方式</TableHead>
                <TableHead className="text-right">总订单</TableHead>
                <TableHead className="text-right">成功率</TableHead>
                <TableHead className="text-right hidden md:table-cell">失败 / 过期率</TableHead>
                <TableHead className="text-right hidden lg:table-cell">平均 / P95 耗时</TableHead>
                <TableHead className="text-right">实收贡献</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row) => (
                <TableRow key={`${row.provider}-${row.method}`}>
                  <TableCell className="font-medium text-foreground">
                    {row.provider || '未知渠道'}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-normal">
                      {row.method || '未知'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {fmtNum(row.total_count)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Badge
                      variant={
                        row.success_rate >= 90
                          ? 'success'
                          : row.success_rate >= 70
                            ? 'warning'
                            : 'destructive'
                      }
                      className="justify-center min-w-[4rem] font-mono tabular-nums"
                    >
                      {fmtPct(row.success_rate)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right hidden md:table-cell text-xs text-muted-foreground font-mono tabular-nums">
                    {fmtPct(row.failure_rate)} / {fmtPct(row.expired_rate)}
                  </TableCell>
                  <TableCell className="text-right hidden lg:table-cell text-xs text-muted-foreground tabular-nums">
                    {formatDuration(row.avg_completion_secs)} / {formatDuration(row.p95_completion_secs)}
                  </TableCell>
                  <TableCell className="text-right font-mono font-medium tabular-nums">
                    {fmtMoney(row.revenue)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

function AnomalyTable({
  data,
  totalLoaded,
  loading,
  onInspectUser,
  onOpenOrder,
  category,
  onClearCategory,
  hideRetried,
  onToggleHideRetried,
}: {
  data: AnomalyRecord[]
  totalLoaded: number
  loading: boolean
  onInspectUser: (userId: number, username?: string) => void
  onOpenOrder?: (record: AnomalyRecord) => void
  category: AnomalyCategory
  onClearCategory: () => void
  hideRetried: boolean
  onToggleHideRetried: () => void
}) {
  const categoryLabel: Record<AnomalyCategory, string> = {
    all: '',
    pending: '超时待支付',
    timing: '时序异常',
    value: '金额与单号异常',
    high: '高优先级',
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 flex-row items-start justify-between space-y-0 gap-3 flex-wrap">
        <div>
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            异常订单巡检清单
            {category !== 'all' && (
              <button
                type="button"
                onClick={onClearCategory}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[11px] font-normal text-muted-foreground hover:text-foreground"
                title="清除筛选"
              >
                {categoryLabel[category]} ×
              </button>
            )}
          </CardTitle>
          <CardDescription className="mt-1">
            按优先级排序：数据一致性问题与滞留超 24h 的单优先；1 小时内已换单支付成功的标记为「已重拍」（最多 50 条）
          </CardDescription>
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hideRetried}
            onChange={onToggleHideRetried}
            className="h-3.5 w-3.5 rounded border-border accent-primary"
          />
          隐藏已重拍订单
        </label>
      </CardHeader>
      <CardContent className="p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={5} columns={7} />
          </div>
        ) : data.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={ShieldCheck}
              title={totalLoaded > 0 ? '当前筛选下没有异常订单' : '无异常充值订单'}
              description={
                totalLoaded > 0 ? '尝试清除卡片筛选或取消隐藏已重拍订单' : '当前审计窗口内所有订单状态与金额校验均正常'
              }
              className="border-none bg-transparent py-6"
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[56px]">级别</TableHead>
                <TableHead className="w-[72px]">ID</TableHead>
                <TableHead>用户</TableHead>
                <TableHead>支付方式</TableHead>
                <TableHead>状态</TableHead>
                <TableHead>异常原因</TableHead>
                <TableHead className="text-right hidden md:table-cell">实付金额</TableHead>
                <TableHead className="text-right hidden lg:table-cell">滞留时长</TableHead>
                <TableHead className="text-right">创建时间</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row) => {
                const sev = SEVERITY_META[row.severity || 'medium'] || SEVERITY_META.medium
                return (
                  <TableRow
                    key={row.id}
                    className={cn(onOpenOrder && 'cursor-pointer', row.retried_success && 'opacity-70')}
                    onClick={(e) => {
                      if (!onOpenOrder || (e.target as HTMLElement).closest('button')) return
                      onOpenOrder(row)
                    }}
                  >
                    <TableCell>
                      <span
                        className={cn(
                          'inline-flex items-center justify-center rounded border px-1.5 py-px text-[10px] font-semibold',
                          sev.className
                        )}
                      >
                        {sev.label}
                      </span>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">#{row.id}</TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => onInspectUser(row.user_id, row.username || undefined)}
                        className="group flex flex-col text-left"
                        title="点击查看用户详情抽屉"
                      >
                        <span className="inline-flex items-center gap-1 font-medium text-foreground group-hover:text-primary transition-colors">
                          <span>{row.username || `用户 #${row.user_id}`}</span>
                          <ArrowUpRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                          ID: {row.user_id}
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start gap-1">
                        <PaymentMethodChip method={row.payment_method} />
                        <PaymentProviderLabel provider={row.payment_provider} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(row.status_bucket || row.status)}>
                        {statusLabel(row.status_bucket || row.status)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1 max-w-[260px]">
                        {(row.anomaly_reasons || []).map((reason) => (
                          <Badge key={reason} variant="warning" className="font-normal text-[11px]">
                            {reason}
                          </Badge>
                        ))}
                        {row.retried_success && (
                          <Badge
                            variant="success"
                            className="font-normal text-[11px] gap-1"
                            title="该订单创建后 1 小时内，同一用户已有另一笔成功充值"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            已重拍成功
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right hidden md:table-cell font-mono tabular-nums">
                      {fmtMoney(row.money)}
                    </TableCell>
                    <TableCell className="text-right hidden lg:table-cell text-xs text-muted-foreground tabular-nums">
                      {formatDuration(row.age_hours * 3600)}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                      {fmtTime(row.create_time)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
