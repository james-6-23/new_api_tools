import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import {
  TrendingUp,
  TrendingDown,
  ArrowRight,
  RefreshCw,
  CalendarDays,
  CalendarRange,
  Calendar as CalendarIcon,
  Trophy,
  CreditCard,
  Activity,
  Zap,
  Filter,
  Users,
  BarChart3,
  LineChart,
  HelpCircle,
  ArrowUpRight,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Select } from './ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './ui/dialog'
import { Skeleton } from './ui/skeleton'
import { EmptyState } from './ui/page-shell'
import { ThemedEChart, type ChartThemeTokens, echarts } from './ui/echart-box'
import { cn } from '../lib/utils'

interface Props {
  active: boolean
}

interface RealtimeStats {
  today_money: number
  today_count: number
  yesterday_money: number
  yesterday_count: number
  day_growth: number
  week_money: number
  week_count: number
  last_week_money: number
  last_week_count: number
  week_growth: number
  month_money: number
  month_count: number
  last_month_money: number
  last_month_count: number
  month_growth: number
}
interface TrendPoint {
  date: string
  timestamp: number
  count: number
  money: number
  amount: number
  success_count: number
  success_money: number
}
interface FinancialSummary {
  period: string
  revenue: number
  count: number
  avg_order: number
  growth_rate: number
  amount: number
  success_rate: number
}
interface TopUser {
  user_id: number
  username: string
  count: number
  money: number
  amount: number
}
interface PaymentDist {
  method: string
  count: number
  money: number
  percentage: number
}
interface HeatmapPoint {
  day_of_week: number
  hour: number
  count: number
  money: number
}
interface FunnelStatus {
  status: string
  count: number
  money: number
}
interface FunnelPayment {
  method: string
  total_count: number
  success_count: number
  success_rate: number
}
interface FunnelData {
  status_breakdown: FunnelStatus[]
  by_payment_method: FunnelPayment[]
  avg_completion_secs: number
  total_count: number
}
interface PayerCohorts {
  days: number
  paying_users: number
  first_time_payers: number
  repeat_payers: number
  repeat_rate: number
  total_revenue: number
  arppu: number
  avg_orders_per_payer: number
  avg_first_pay_delay_hours: number
  repeat_revenue_share: number
  top1_revenue_share: number
  top5_revenue_share: number
  top10_revenue_share: number
}

type Granularity = 'daily' | 'weekly' | 'monthly'
type TrendChartType = 'bar' | 'line'

const fmtMoney = (n: number) => `¥${(n || 0).toFixed(2)}`
const fmtExactMoney = (n: number) =>
  `¥${(n || 0).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
const fmtNum = (n: number) => (n || 0).toLocaleString('zh-CN')
const fmtPct = (n: number) => `${(n || 0).toFixed(2)}%`

function GrowthBadge({ value }: { value: number }) {
  if (!isFinite(value) || value === 0) {
    return (
      <span className="inline-flex items-center text-xs text-muted-foreground gap-1 tabular-nums">
        <ArrowRight className="h-3 w-3" />
        持平
      </span>
    )
  }
  const positive = value > 0
  return (
    <span
      className={cn(
        'inline-flex items-center text-xs gap-1 font-medium tabular-nums',
        positive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
      )}
    >
      {positive ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
      {Math.abs(value).toFixed(2)}%
    </span>
  )
}

export function TopUpAnalytics({ active }: Props) {
  const { showToast } = useToast()
  const { token } = useAuth()
  const { inspectUser } = useInspector()
  const apiUrl = import.meta.env.VITE_API_URL || ''

  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const [realtime, setRealtime] = useState<RealtimeStats | null>(null)
  const [trends, setTrends] = useState<TrendPoint[]>([])
  const [trendGranularity, setTrendGranularity] = useState<Granularity>('daily')
  const [trendDays, setTrendDays] = useState(30)
  const [trendChartType, setTrendChartType] = useState<TrendChartType>('bar')
  const [financial, setFinancial] = useState<FinancialSummary[]>([])
  const [financialMonths, setFinancialMonths] = useState(12)
  const [topUsers, setTopUsers] = useState<TopUser[]>([])
  const [topUsersDays, setTopUsersDays] = useState(30)
  const [topUsersLimit, setTopUsersLimit] = useState(10)
  const [payment, setPayment] = useState<PaymentDist[]>([])
  const [paymentDays, setPaymentDays] = useState(30)
  const [heatmap, setHeatmap] = useState<HeatmapPoint[]>([])
  const [heatmapDays, setHeatmapDays] = useState(30)
  const [funnel, setFunnel] = useState<FunnelData | null>(null)
  const [funnelDays, setFunnelDays] = useState(30)
  const [payerCohorts, setPayerCohorts] = useState<PayerCohorts | null>(null)
  const [payerDays, setPayerDays] = useState(30)

  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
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
      } catch (e) {
        console.error(`fetch ${path} error:`, e)
        return null
      }
    },
    [apiUrl, headers]
  )

  const fetchRealtime = useCallback(async () => {
    const d = await safeFetch<RealtimeStats>('/api/top-ups/analytics/realtime')
    if (d) setRealtime(d)
  }, [safeFetch])

  const fetchTrends = useCallback(async () => {
    const d = await safeFetch<TrendPoint[]>(
      `/api/top-ups/analytics/trends?granularity=${trendGranularity}&days=${trendDays}`
    )
    if (d) setTrends(d)
  }, [safeFetch, trendGranularity, trendDays])

  const fetchFinancial = useCallback(async () => {
    const d = await safeFetch<FinancialSummary[]>(
      `/api/top-ups/analytics/financial-summary?months=${financialMonths}`
    )
    if (d) setFinancial(d)
  }, [safeFetch, financialMonths])

  const fetchTopUsers = useCallback(async () => {
    const d = await safeFetch<TopUser[]>(
      `/api/top-ups/analytics/top-users?limit=${topUsersLimit}&days=${topUsersDays}`
    )
    if (d) setTopUsers(d)
  }, [safeFetch, topUsersLimit, topUsersDays])

  const fetchPayment = useCallback(async () => {
    const d = await safeFetch<PaymentDist[]>(
      `/api/top-ups/analytics/payment-distribution?days=${paymentDays}`
    )
    if (d) setPayment(d)
  }, [safeFetch, paymentDays])

  const fetchHeatmap = useCallback(async () => {
    const d = await safeFetch<HeatmapPoint[]>(
      `/api/top-ups/analytics/heatmap?days=${heatmapDays}`
    )
    if (d) setHeatmap(d)
  }, [safeFetch, heatmapDays])

  const fetchFunnel = useCallback(async () => {
    const d = await safeFetch<FunnelData>(`/api/top-ups/analytics/funnel?days=${funnelDays}`)
    if (d) setFunnel(d)
  }, [safeFetch, funnelDays])

  const fetchPayerCohorts = useCallback(async () => {
    const d = await safeFetch<PayerCohorts>(
      `/api/top-ups/analytics/payer-cohorts?days=${payerDays}`
    )
    if (d) setPayerCohorts(d)
  }, [safeFetch, payerDays])

  useEffect(() => {
    if (!active || initialLoadedRef.current) return
    initialLoadedRef.current = true
    setLoading(true)
    Promise.all([
      fetchRealtime(),
      fetchTrends(),
      fetchFinancial(),
      fetchTopUsers(),
      fetchPayment(),
      fetchHeatmap(),
      fetchFunnel(),
      fetchPayerCohorts(),
    ]).finally(() => setLoading(false))
  }, [
    active,
    fetchRealtime,
    fetchTrends,
    fetchFinancial,
    fetchTopUsers,
    fetchPayment,
    fetchHeatmap,
    fetchFunnel,
    fetchPayerCohorts,
  ])

  useEffect(() => {
    if (initialLoadedRef.current) void fetchTrends()
  }, [fetchTrends])
  useEffect(() => {
    if (initialLoadedRef.current) void fetchFinancial()
  }, [fetchFinancial])
  useEffect(() => {
    if (initialLoadedRef.current) void fetchTopUsers()
  }, [fetchTopUsers])
  useEffect(() => {
    if (initialLoadedRef.current) void fetchPayment()
  }, [fetchPayment])
  useEffect(() => {
    if (initialLoadedRef.current) void fetchHeatmap()
  }, [fetchHeatmap])
  useEffect(() => {
    if (initialLoadedRef.current) void fetchFunnel()
  }, [fetchFunnel])
  useEffect(() => {
    if (initialLoadedRef.current) void fetchPayerCohorts()
  }, [fetchPayerCohorts])

  const handleRefreshAll = async () => {
    setRefreshing(true)
    await Promise.all([
      fetchRealtime(),
      fetchTrends(),
      fetchFinancial(),
      fetchTopUsers(),
      fetchPayment(),
      fetchHeatmap(),
      fetchFunnel(),
      fetchPayerCohorts(),
    ])
    setRefreshing(false)
    showToast('success', '已刷新所有分析数据')
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          仅统计已入账的成功充值订单（实付 CNY 口径），各模块支持独立切换时间窗口
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={handleRefreshAll}
          disabled={refreshing || loading}
          className="h-8 gap-1.5 text-xs"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
          刷新全部
        </Button>
      </div>

      {/* 模块 1：实时对比 */}
      <RealtimeBlock data={realtime} loading={loading} />

      {/* 模块 2：收入趋势 (ECharts) */}
      <TrendsBlock
        data={trends}
        loading={loading}
        granularity={trendGranularity}
        days={trendDays}
        chartType={trendChartType}
        onGranularityChange={setTrendGranularity}
        onDaysChange={setTrendDays}
        onChartTypeChange={setTrendChartType}
      />

      {/* 模块 2.5：付费用户质量 */}
      <PayerQualityBlock
        data={payerCohorts}
        loading={loading}
        days={payerDays}
        onDaysChange={setPayerDays}
      />

      {/* 模块 3 & 4：财务汇总 + Top 用户 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <FinancialBlock
          data={financial}
          loading={loading}
          months={financialMonths}
          onMonthsChange={setFinancialMonths}
        />
        <TopUsersBlock
          data={topUsers}
          loading={loading}
          limit={topUsersLimit}
          days={topUsersDays}
          onLimitChange={setTopUsersLimit}
          onDaysChange={setTopUsersDays}
          onInspectUser={inspectUser}
        />
      </div>

      {/* 模块 5 & 7：支付方式分布 (ECharts Donut) + 漏斗 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <PaymentBlock
          data={payment}
          loading={loading}
          days={paymentDays}
          onDaysChange={setPaymentDays}
        />
        <FunnelBlock
          data={funnel}
          loading={loading}
          days={funnelDays}
          onDaysChange={setFunnelDays}
        />
      </div>

      {/* 模块 6：热力图 */}
      <HeatmapBlock
        data={heatmap}
        loading={loading}
        days={heatmapDays}
        onDaysChange={setHeatmapDays}
      />
    </div>
  )
}

// ============ 模块 1: 实时对比 ============
function RealtimeBlock({ data, loading }: { data: RealtimeStats | null; loading: boolean }) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <Zap className="h-4 w-4 text-muted-foreground" />
          实时经营对比
        </CardTitle>
        <CardDescription>今日 / 本周 / 本月实收金额与同环比变化</CardDescription>
      </CardHeader>
      <CardContent>
        {loading && !data ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
        ) : !data ? (
          <div className="text-xs text-muted-foreground py-6 text-center">暂无实时对比数据</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <ComparePanel
              label="今日实收"
              icon={CalendarIcon}
              value={data.today_money}
              count={data.today_count}
              prevLabel="昨日"
              prevValue={data.yesterday_money}
              prevCount={data.yesterday_count}
              growth={data.day_growth}
            />
            <ComparePanel
              label="本周实收"
              icon={CalendarRange}
              value={data.week_money}
              count={data.week_count}
              prevLabel="上周"
              prevValue={data.last_week_money}
              prevCount={data.last_week_count}
              growth={data.week_growth}
            />
            <ComparePanel
              label="本月实收"
              icon={CalendarDays}
              value={data.month_money}
              count={data.month_count}
              prevLabel="上月"
              prevValue={data.last_month_money}
              prevCount={data.last_month_count}
              growth={data.month_growth}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ComparePanel({
  label,
  icon: Icon,
  value,
  count,
  prevLabel,
  prevValue,
  prevCount,
  growth,
}: {
  label: string
  icon: React.ElementType
  value: number
  count: number
  prevLabel: string
  prevValue: number
  prevCount: number
  growth: number
}) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Icon className="h-3.5 w-3.5" />
          {label}
        </div>
        <GrowthBadge value={growth} />
      </div>
      <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
        {fmtExactMoney(value)}
      </div>
      <div className="flex items-center justify-between text-xs text-muted-foreground border-t border-border/70 pt-2 tabular-nums">
        <span>{fmtNum(count)} 笔入账</span>
        <span>
          {prevLabel} <strong className="font-medium text-foreground">{fmtMoney(prevValue)}</strong> ({fmtNum(prevCount)} 笔)
        </span>
      </div>
    </div>
  )
}

// ============ 模块 2.5: 付费用户质量 ============
function PayerQualityBlock({
  data,
  loading,
  days,
  onDaysChange,
}: {
  data: PayerCohorts | null
  loading: boolean
  days: number
  onDaysChange: (d: number) => void
}) {
  const delayText = data?.avg_first_pay_delay_hours
    ? data.avg_first_pay_delay_hours < 24
      ? `${data.avg_first_pay_delay_hours.toFixed(1)} 小时`
      : `${(data.avg_first_pay_delay_hours / 24).toFixed(1)} 天`
    : '-'

  return (
    <Card>
      <CardHeader className="pb-3 flex-row items-start justify-between space-y-0 gap-3">
        <div>
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            付费用户质量
          </CardTitle>
          <CardDescription className="mt-1">首充转化、复购率、ARPPU 与头部用户收入集中度</CardDescription>
        </div>
        <Select
          value={days.toString()}
          onChange={(e) => onDaysChange(parseInt(e.target.value, 10))}
          className="h-8 text-xs w-28 shrink-0"
        >
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
          <option value="90">近 90 天</option>
          <option value="365">近 1 年</option>
        </Select>
      </CardHeader>
      <CardContent>
        {loading && !data ? (
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
        ) : !data ? (
          <div className="text-xs text-muted-foreground py-6 text-center">暂无客群数据</div>
        ) : (
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            <MetricPanel
              label="付费用户"
              value={fmtNum(data.paying_users)}
              detail={`首充 ${fmtNum(data.first_time_payers)} 人 · 复购 ${fmtNum(data.repeat_payers)} 人`}
            />
            <MetricPanel
              label="ARPPU (客单贡献)"
              value={fmtMoney(data.arppu)}
              detail={`人均充值 ${data.avg_orders_per_payer.toFixed(2)} 笔`}
            />
            <MetricPanel
              label="用户复购率"
              value={fmtPct(data.repeat_rate)}
              detail={`复购金额占比 ${fmtPct(data.repeat_revenue_share)}`}
            />
            <MetricPanel
              label="注册首充耗时"
              value={delayText}
              detail={`Top 5 用户贡献 ${fmtPct(data.top5_revenue_share)}`}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function MetricPanel({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight tabular-nums text-foreground">
        {value}
      </div>
      <div className="mt-1 text-xs text-muted-foreground tabular-nums truncate">{detail}</div>
    </div>
  )
}

// ============ 模块 2: 收入趋势 (ECharts) ============
function TrendsBlock({
  data,
  loading,
  granularity,
  days,
  chartType,
  onGranularityChange,
  onDaysChange,
  onChartTypeChange,
}: {
  data: TrendPoint[]
  loading: boolean
  granularity: Granularity
  days: number
  chartType: TrendChartType
  onGranularityChange: (g: Granularity) => void
  onDaysChange: (d: number) => void
  onChartTypeChange: (t: TrendChartType) => void
}) {
  const points = useMemo(() => data || [], [data])
  const totalRevenue = useMemo(
    () => points.reduce((sum, p) => sum + (p.success_money || 0), 0),
    [points]
  )
  const totalSuccessOrders = useMemo(
    () => points.reduce((sum, p) => sum + (p.success_count || 0), 0),
    [points]
  )
  const hasActivity = useMemo(
    () => points.some((p) => (p.success_money || 0) > 0 || (p.count || 0) > 0),
    [points]
  )

  const buildOption = useCallback(
    (tokens: ChartThemeTokens, ec: typeof echarts) => {
      const labels = points.map((p) =>
        granularity === 'daily' && p.date.length >= 10 ? p.date.slice(5) : p.date
      )
      const revenues = points.map((p) => Number((p.success_money || 0).toFixed(2)))
      const counts = points.map((p) => Number(p.success_count || 0))

      const mainSeries =
        chartType === 'bar'
          ? {
              name: '实收金额 (¥)',
              type: 'bar',
              yAxisIndex: 0,
              barMaxWidth: 22,
              itemStyle: {
                color: tokens.isDark ? 'rgba(129, 140, 248, 0.78)' : 'rgba(79, 70, 229, 0.82)',
                borderRadius: [3, 3, 0, 0],
              },
              emphasis: {
                itemStyle: { color: tokens.primary },
              },
              data: revenues,
            }
          : {
              name: '实收金额 (¥)',
              type: 'line',
              yAxisIndex: 0,
              smooth: 0.3,
              symbol: 'circle',
              symbolSize: 5,
              showSymbol: points.length <= 16,
              lineStyle: { width: 2, color: tokens.primary },
              itemStyle: { color: tokens.primary },
              areaStyle: {
                color: new ec.graphic.LinearGradient(0, 0, 0, 1, [
                  {
                    offset: 0,
                    color: tokens.isDark
                      ? 'rgba(129, 140, 248, 0.22)'
                      : 'rgba(79, 70, 229, 0.14)',
                  },
                  { offset: 1, color: 'rgba(129, 140, 248, 0)' },
                ]),
              },
              data: revenues,
            }

      return {
        animationDuration: 300,
        grid: { top: 34, right: 48, bottom: 26, left: 54 },
        legend: {
          top: 0,
          right: 0,
          itemWidth: 10,
          itemHeight: 6,
          textStyle: { color: tokens.axisText, fontSize: 11 },
        },
        tooltip: {
          trigger: 'axis',
          backgroundColor: tokens.tooltipBg,
          borderColor: tokens.tooltipBorder,
          borderWidth: 1,
          padding: [8, 12],
          textStyle: { color: tokens.tooltipText, fontSize: 12 },
          axisPointer: {
            type: chartType === 'bar' ? 'shadow' : 'line',
            shadowStyle: {
              color: tokens.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)',
            },
          },
          formatter: (params: unknown) => {
            const items = Array.isArray(params) ? params : []
            if (items.length === 0) return ''
            const idx = (items[0] as { dataIndex?: number }).dataIndex ?? 0
            const pt = points[idx]
            if (!pt) return ''
            return `
              <div style="min-width:165px;font-family:inherit">
                <div style="font-size:11px;color:${tokens.axisText};margin-bottom:6px;font-weight:500">${pt.date}</div>
                <div style="display:flex;justify-content:space-between;gap:16px">
                  <span style="display:inline-flex;align-items:center;gap:6px"><span style="width:7px;height:7px;border-radius:2px;background:${tokens.primary}"></span>实收金额</span>
                  <span style="font-variant-numeric:tabular-nums;font-weight:600">¥${(pt.success_money || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
                <div style="display:flex;justify-content:space-between;gap:16px;margin-top:4px">
                  <span style="display:inline-flex;align-items:center;gap:6px"><span style="width:7px;height:7px;border-radius:99px;background:${tokens.emerald}"></span>成功订单</span>
                  <span style="font-variant-numeric:tabular-nums;font-weight:600">${(pt.success_count || 0).toLocaleString('zh-CN')} / ${(pt.count || 0).toLocaleString('zh-CN')} 笔</span>
                </div>
              </div>
            `
          },
        },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: {
            color: tokens.axisText,
            fontSize: 11,
            hideOverlap: true,
          },
        },
        yAxis: [
          {
            type: 'value',
            splitNumber: 4,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { lineStyle: { color: tokens.splitLine } },
            axisLabel: {
              color: tokens.axisText,
              fontSize: 11,
              formatter: (v: number) =>
                v >= 10000 ? `¥${(v / 1000).toFixed(0)}k` : `¥${v}`,
            },
          },
          {
            type: 'value',
            splitNumber: 4,
            axisLine: { show: false },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: {
              color: tokens.axisText,
              fontSize: 11,
              formatter: (v: number) => `${v}笔`,
            },
          },
        ],
        series: [
          mainSeries,
          {
            name: '入账笔数',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.3,
            symbol: 'circle',
            symbolSize: 4,
            showSymbol: false,
            lineStyle: { width: 1.75, color: tokens.emerald, type: chartType === 'line' ? 'dashed' : 'solid' },
            itemStyle: { color: tokens.emerald },
            data: counts,
          },
        ],
      }
    },
    [points, granularity, chartType]
  )

  return (
    <Card>
      <CardHeader className="pb-3 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
              实收金额趋势
            </CardTitle>
            <CardDescription className="mt-1">按时间粒度聚合成功充值实收金额与订单笔数</CardDescription>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-muted-foreground">
              区间实收 ({fmtNum(totalSuccessOrders)} 笔)
            </div>
            <div className="text-lg font-semibold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
              {fmtExactMoney(totalRevenue)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
            {(['daily', 'weekly', 'monthly'] as Granularity[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onGranularityChange(g)}
                className={cn(
                  'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                  granularity === g
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {g === 'daily' ? '按日' : g === 'weekly' ? '按周' : '按月'}
              </button>
            ))}
          </div>

          <Select
            value={days.toString()}
            onChange={(e) => onDaysChange(parseInt(e.target.value, 10))}
            className="h-8 text-xs w-28"
          >
            <option value="7">近 7 天</option>
            <option value="14">近 14 天</option>
            <option value="30">近 30 天</option>
            <option value="60">近 60 天</option>
            <option value="90">近 90 天</option>
            <option value="180">近 180 天</option>
            <option value="365">近 365 天</option>
          </Select>

          <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
            <button
              type="button"
              onClick={() => onChartTypeChange('bar')}
              aria-label="柱状图"
              aria-pressed={chartType === 'bar'}
              title="柱状图"
              className={cn(
                'px-2 h-7 rounded flex items-center justify-center transition-colors',
                chartType === 'bar'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <BarChart3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChartTypeChange('line')}
              aria-label="折线面积图"
              aria-pressed={chartType === 'line'}
              title="折线面积图"
              className={cn(
                'px-2 h-7 rounded flex items-center justify-center transition-colors',
                chartType === 'line'
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <LineChart className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading && points.length === 0 ? (
          <Skeleton className="h-[260px] w-full" />
        ) : points.length === 0 || !hasActivity ? (
          <EmptyState
            icon={BarChart3}
            title="当前区间内暂无充值数据"
            description="尝试切换更大的时间窗口查看历史收益曲线"
            className="h-[250px] border-none bg-muted/20"
          />
        ) : (
          <ThemedEChart buildOption={buildOption} height={270} />
        )}
      </CardContent>
    </Card>
  )
}

// ============ 模块 3: 月度财务汇总 ============
function FinancialBlock({
  data,
  loading,
  months,
  onMonthsChange,
}: {
  data: FinancialSummary[]
  loading: boolean
  months: number
  onMonthsChange: (m: number) => void
}) {
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader className="pb-3 flex-row items-start justify-between space-y-0 gap-3">
        <div>
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-muted-foreground" />
            月度财务汇总
          </CardTitle>
          <CardDescription className="mt-1">近 N 个月成功充值收入、客单价与月环比</CardDescription>
        </div>
        <Select
          value={months.toString()}
          onChange={(e) => onMonthsChange(parseInt(e.target.value, 10))}
          className="h-8 text-xs w-24 shrink-0"
        >
          <option value="6">近 6 月</option>
          <option value="12">近 12 月</option>
          <option value="24">近 24 月</option>
        </Select>
      </CardHeader>
      <CardContent className="flex-1 p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
        {loading && data.length === 0 ? (
          <div className="p-4 space-y-2.5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-8 w-full" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={CalendarDays}
              title="暂无月度汇总"
              className="border-none bg-transparent py-8"
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>月份</TableHead>
                <TableHead className="text-right">实收金额</TableHead>
                <TableHead className="text-right hidden sm:table-cell">笔数</TableHead>
                <TableHead className="text-right hidden md:table-cell">客单价</TableHead>
                <TableHead className="text-right">月环比</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row, i) => (
                <TableRow key={row.period || i}>
                  <TableCell className="font-mono text-xs font-medium tabular-nums">
                    {row.period}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums font-medium">
                    {fmtExactMoney(row.revenue)}
                  </TableCell>
                  <TableCell className="text-right hidden sm:table-cell tabular-nums text-muted-foreground">
                    {fmtNum(row.count)}
                  </TableCell>
                  <TableCell className="text-right hidden md:table-cell font-mono tabular-nums text-muted-foreground">
                    {fmtMoney(row.avg_order)}
                  </TableCell>
                  <TableCell className="text-right">
                    {i === data.length - 1 ? (
                      <span className="text-muted-foreground text-xs">-</span>
                    ) : (
                      <GrowthBadge value={row.growth_rate} />
                    )}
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

// ============ 模块 4: Top 用户 ============
function TopUsersBlock({
  data,
  loading,
  limit,
  days,
  onLimitChange,
  onDaysChange,
  onInspectUser,
}: {
  data: TopUser[]
  loading: boolean
  limit: number
  days: number
  onLimitChange: (n: number) => void
  onDaysChange: (n: number) => void
  onInspectUser: (userId: number, username?: string) => void
}) {
  const max = Math.max(1, ...data.map((u) => u.money || 0))
  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3 flex-row items-start justify-between space-y-0 gap-3 flex-wrap">
        <div>
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            头部充值用户排行
          </CardTitle>
          <CardDescription className="mt-1">按实收金额排序，点击用户可查看详情抽屉</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={limit.toString()}
            onChange={(e) => onLimitChange(parseInt(e.target.value, 10))}
            className="h-8 text-xs w-20"
          >
            <option value="5">Top 5</option>
            <option value="10">Top 10</option>
            <option value="20">Top 20</option>
            <option value="50">Top 50</option>
          </Select>
          <Select
            value={days.toString()}
            onChange={(e) => onDaysChange(parseInt(e.target.value, 10))}
            className="h-8 text-xs w-24"
          >
            <option value="7">近 7 天</option>
            <option value="30">近 30 天</option>
            <option value="90">近 90 天</option>
            <option value="365">近 1 年</option>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="flex-1">
        {loading && data.length === 0 ? (
          <div className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-11 w-full" />
            ))}
          </div>
        ) : data.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title="暂无充值排行"
            className="border-none bg-transparent py-8"
          />
        ) : (
          <div className="space-y-1.5 max-h-[340px] overflow-y-auto custom-scrollbar pr-1">
            {data.map((u, i) => {
              const pct = (u.money / max) * 100
              return (
                <button
                  key={u.user_id}
                  type="button"
                  onClick={() => onInspectUser(u.user_id, u.username || undefined)}
                  className="w-full text-left group rounded-md px-2.5 py-2 hover:bg-muted/50 transition-colors flex items-center gap-3"
                >
                  <span
                    className={cn(
                      'w-5 h-5 rounded text-[11px] font-mono font-semibold tabular-nums flex items-center justify-center shrink-0 border',
                      i === 0
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                        : 'border-border bg-muted/50 text-muted-foreground'
                    )}
                  >
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground truncate">
                        <span className="truncate">{u.username || `用户 #${u.user_id}`}</span>
                        <ArrowUpRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                      </span>
                      <span className="text-xs font-mono font-semibold tabular-nums shrink-0">
                        {fmtExactMoney(u.money)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-foreground/75 rounded-full transition-all"
                        style={{ width: `${Math.max(pct, 2)}%` }}
                      />
                    </div>
                    <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                      ID #{u.user_id} · {fmtNum(u.count)} 笔 · 入账 ${fmtNum(u.amount)}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ============ 模块 5: 支付方式分布 (ECharts Donut) ============
function PaymentBlock({
  data,
  loading,
  days,
  onDaysChange,
}: {
  data: PaymentDist[]
  loading: boolean
  days: number
  onDaysChange: (d: number) => void
}) {
  const buildOption = useCallback(
    (tokens: ChartThemeTokens) => ({
      animationDuration: 300,
      color: tokens.palette,
      tooltip: {
        trigger: 'item',
        backgroundColor: tokens.tooltipBg,
        borderColor: tokens.tooltipBorder,
        borderWidth: 1,
        padding: [8, 12],
        textStyle: { color: tokens.tooltipText, fontSize: 12 },
        formatter: (param: { name?: string; value?: number; percent?: number }) =>
          `<div style="font-family:inherit">
            <div style="font-weight:600;margin-bottom:3px">${param.name || '未知'}</div>
            <div style="font-variant-numeric:tabular-nums">实收 ¥${Number(param.value || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${(param.percent || 0).toFixed(1)}%)</div>
          </div>`,
      },
      series: [
        {
          name: '支付方式',
          type: 'pie',
          radius: ['56%', '82%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: true,
          itemStyle: {
            borderColor: tokens.tooltipBg,
            borderWidth: 2,
            borderRadius: 4,
          },
          label: { show: false },
          data: data.map((p) => ({
            name: p.method || '未知',
            value: Number((p.money || 0).toFixed(2)),
          })),
        },
      ],
    }),
    [data]
  )

  const dotColors = [
    'bg-indigo-500',
    'bg-emerald-500',
    'bg-amber-500',
    'bg-cyan-500',
    'bg-violet-500',
    'bg-rose-500',
    'bg-slate-500',
  ]

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3 flex-row items-start justify-between space-y-0 gap-3">
        <div>
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-muted-foreground" />
            支付方式分布
          </CardTitle>
          <CardDescription className="mt-1">按成功充值实收金额占比</CardDescription>
        </div>
        <Select
          value={days.toString()}
          onChange={(e) => onDaysChange(parseInt(e.target.value, 10))}
          className="h-8 text-xs w-24 shrink-0"
        >
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
          <option value="90">近 90 天</option>
          <option value="365">近 1 年</option>
        </Select>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col justify-center">
        {loading && data.length === 0 ? (
          <Skeleton className="h-52 w-full" />
        ) : data.length === 0 ? (
          <EmptyState
            icon={CreditCard}
            title="暂无支付方式分布"
            className="border-none bg-transparent py-8"
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-5">
              <ThemedEChart buildOption={buildOption} height={180} />
            </div>
            <div className="sm:col-span-7 space-y-2">
              {data.map((p, i) => (
                <div key={p.method || i} className="flex items-center gap-2 text-xs">
                  <span
                    className={cn(
                      'w-2.5 h-2.5 rounded-sm shrink-0',
                      dotColors[i % dotColors.length]
                    )}
                  />
                  <span className="flex-1 truncate font-medium text-foreground">
                    {p.method || '未知'}
                  </span>
                  <span className="text-muted-foreground tabular-nums">{fmtNum(p.count)} 笔</span>
                  <span className="font-mono tabular-nums font-medium w-20 text-right">
                    {fmtMoney(p.money)}
                  </span>
                  <Badge variant="outline" className="font-mono tabular-nums text-[11px] w-14 justify-center">
                    {fmtPct(p.percentage)}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ============ 模块 6: 24x7 热力图 ============
function HeatmapBlock({
  data,
  loading,
  days,
  onDaysChange,
}: {
  data: HeatmapPoint[]
  loading: boolean
  days: number
  onDaysChange: (d: number) => void
}) {
  const grid = useMemo(() => {
    const g: HeatmapPoint[][] = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => ({ day_of_week: 0, hour: 0, count: 0, money: 0 }))
    )
    let max = 0
    for (const pt of data) {
      if (pt.day_of_week >= 0 && pt.day_of_week < 7 && pt.hour >= 0 && pt.hour < 24) {
        g[pt.day_of_week][pt.hour] = pt
        if (pt.count > max) max = pt.count
      }
    }
    return { g, max: Math.max(1, max) }
  }, [data])

  const dayLabels = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

  const cellColor = (count: number) => {
    if (count === 0) return 'bg-muted/40'
    const ratio = count / grid.max
    if (ratio > 0.8) return 'bg-indigo-600 dark:bg-indigo-400'
    if (ratio > 0.6) return 'bg-indigo-500/80'
    if (ratio > 0.4) return 'bg-indigo-500/60'
    if (ratio > 0.2) return 'bg-indigo-500/40'
    if (ratio > 0.05) return 'bg-indigo-500/25'
    return 'bg-indigo-500/15'
  }

  return (
    <Card>
      <CardHeader className="pb-3 flex-row items-start justify-between space-y-0 gap-3">
        <div>
          <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <span>充值时段热力图</span>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 rounded-full text-muted-foreground hover:text-foreground"
                  aria-label="查看充值时段热力图说明"
                  title="查看说明"
                >
                  <HelpCircle className="h-3.5 w-3.5" />
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-xl">
                <DialogHeader>
                  <DialogTitle>充值时段热力图说明</DialogTitle>
                  <DialogDescription>
                    用来观察最近一段时间内，用户在每周各小时段的成功充值活跃度。
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-xs leading-5 text-muted-foreground">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-muted/30 p-3">
                      <div className="font-medium text-foreground mb-0.5">横轴</div>
                      <div>一天 24 小时，顶部每隔 3 小时显示一个刻度。</div>
                    </div>
                    <div className="rounded-lg border border-border bg-muted/30 p-3">
                      <div className="font-medium text-foreground mb-0.5">纵轴</div>
                      <div>周日到周六，后端按 0=周日、6=周六返回。</div>
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="font-medium text-foreground mb-0.5">颜色含义</div>
                    <div>
                      每个格子代表某个“星期几 + 小时”的成功充值笔数。颜色越深表示该时段相对充值笔数越多。
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <div className="font-medium text-foreground mb-1">统计口径</div>
                    <ul className="list-disc space-y-1 pl-4">
                      <li>只统计成功充值，不包含待处理或失败订单。</li>
                      <li>统计的是充值笔数，金额在鼠标悬停提示中辅助查看。</li>
                      <li>切换天数窗口后，颜色深浅会按当前范围内的最大笔数重新归一化。</li>
                      <li>时间按本地时区聚合。</li>
                    </ul>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </CardTitle>
          <CardDescription className="mt-1">按星期 × 小时统计成功充值笔数（本地时区）</CardDescription>
        </div>
        <Select
          value={days.toString()}
          onChange={(e) => onDaysChange(parseInt(e.target.value, 10))}
          className="h-8 text-xs w-24 shrink-0"
        >
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
          <option value="60">近 60 天</option>
          <option value="90">近 90 天</option>
        </Select>
      </CardHeader>
      <CardContent>
        {loading && data.length === 0 ? (
          <Skeleton className="h-52 w-full" />
        ) : (
          <div className="overflow-x-auto">
            <div className="inline-block min-w-full">
              <div className="flex pl-10 mb-1">
                {Array.from({ length: 24 }, (_, h) => (
                  <div
                    key={h}
                    className="flex-1 min-w-[16px] text-center text-[10px] text-muted-foreground tabular-nums"
                  >
                    {h % 3 === 0 ? `${h}` : ''}
                  </div>
                ))}
              </div>
              {dayLabels.map((label, dow) => (
                <div key={dow} className="flex items-center mb-1">
                  <div className="w-10 text-xs text-muted-foreground text-right pr-2 shrink-0">
                    {label}
                  </div>
                  {grid.g[dow].map((cell, h) => (
                    <div
                      key={h}
                      className={cn(
                        'flex-1 min-w-[16px] h-5 mx-[1.5px] rounded-[3px] transition-colors hover:ring-1 hover:ring-foreground/50',
                        cellColor(cell.count)
                      )}
                      title={`${label} ${String(h).padStart(2, '0')}:00 · ${cell.count} 笔 · ${fmtMoney(cell.money)}`}
                    />
                  ))}
                </div>
              ))}
              <div className="flex items-center justify-end gap-1.5 mt-3 text-[11px] text-muted-foreground">
                <span>少</span>
                <div className="w-3.5 h-3 rounded-[2px] bg-muted/40" />
                <div className="w-3.5 h-3 rounded-[2px] bg-indigo-500/15" />
                <div className="w-3.5 h-3 rounded-[2px] bg-indigo-500/30" />
                <div className="w-3.5 h-3 rounded-[2px] bg-indigo-500/50" />
                <div className="w-3.5 h-3 rounded-[2px] bg-indigo-500/75" />
                <div className="w-3.5 h-3 rounded-[2px] bg-indigo-600 dark:bg-indigo-400" />
                <span>多</span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ============ 模块 7: 转化漏斗 ============
function FunnelBlock({
  data,
  loading,
  days,
  onDaysChange,
}: {
  data: FunnelData | null
  loading: boolean
  days: number
  onDaysChange: (d: number) => void
}) {
  const statusColor = (s: string) =>
    s === 'success'
      ? 'bg-emerald-500'
      : s === 'pending'
        ? 'bg-amber-500'
        : s === 'expired'
          ? 'bg-zinc-400 dark:bg-zinc-500'
          : s === 'unknown'
            ? 'bg-violet-500'
            : 'bg-red-500'

  const statusLabel = (s: string) =>
    s === 'success'
      ? '成功'
      : s === 'pending'
        ? '待处理'
        : s === 'expired'
          ? '已过期'
          : s === 'unknown'
            ? '未知'
            : '失败'

  const total = data?.total_count || 0

  return (
    <Card className="flex flex-col">
      <CardHeader className="pb-3 flex-row items-start justify-between space-y-0 gap-3">
        <div>
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            支付转化漏斗
          </CardTitle>
          <CardDescription className="mt-1">订单状态分布与各支付方式转化率</CardDescription>
        </div>
        <Select
          value={days.toString()}
          onChange={(e) => onDaysChange(parseInt(e.target.value, 10))}
          className="h-8 text-xs w-24 shrink-0"
        >
          <option value="7">近 7 天</option>
          <option value="30">近 30 天</option>
          <option value="90">近 90 天</option>
          <option value="365">近 1 年</option>
        </Select>
      </CardHeader>
      <CardContent className="flex-1 space-y-4">
        {loading && !data ? (
          <Skeleton className="h-52 w-full" />
        ) : !data ? (
          <EmptyState
            icon={Filter}
            title="暂无漏斗数据"
            className="border-none bg-transparent py-8"
          />
        ) : (
          <>
            <div className="space-y-2.5">
              {data.status_breakdown.map((s) => {
                const pct = total > 0 ? (s.count / total) * 100 : 0
                return (
                  <div key={s.status}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <div className="flex items-center gap-2">
                        <span className={cn('w-2 h-2 rounded-full', statusColor(s.status))} />
                        <span className="font-medium text-foreground">{statusLabel(s.status)}</span>
                      </div>
                      <span className="text-muted-foreground tabular-nums">
                        {fmtNum(s.count)} 笔 · {fmtMoney(s.money)} · {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className={cn('h-full rounded-full transition-all', statusColor(s.status))}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="flex items-center justify-between text-xs border-t border-border pt-3">
              <span className="text-muted-foreground">平均支付完成耗时</span>
              <span className="font-medium font-mono tabular-nums text-foreground">
                {data.avg_completion_secs > 0 ? formatDuration(data.avg_completion_secs) : '-'}
              </span>
            </div>

            <div className="border-t border-border pt-3">
              <div className="text-xs font-medium text-muted-foreground mb-2">
                各支付方式成功率
              </div>
              {data.by_payment_method.length === 0 ? (
                <div className="text-xs text-muted-foreground py-2">暂无数据</div>
              ) : (
                <div className="space-y-1.5">
                  {data.by_payment_method.map((p) => (
                    <div key={p.method} className="flex items-center justify-between text-xs">
                      <span className="truncate flex-1 font-medium text-foreground">{p.method}</span>
                      <span className="text-muted-foreground font-mono tabular-nums w-28 text-right">
                        {fmtNum(p.success_count)} / {fmtNum(p.total_count)}
                      </span>
                      <Badge
                        variant={
                          p.success_rate >= 90
                            ? 'success'
                            : p.success_rate >= 70
                              ? 'warning'
                              : 'destructive'
                        }
                        className="ml-2 w-14 justify-center font-mono tabular-nums text-[11px]"
                      >
                        {fmtPct(p.success_rate)}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function formatDuration(secs: number): string {
  if (secs < 60) return `${secs.toFixed(0)} 秒`
  if (secs < 3600) return `${(secs / 60).toFixed(1)} 分钟`
  return `${(secs / 3600).toFixed(2)} 小时`
}
