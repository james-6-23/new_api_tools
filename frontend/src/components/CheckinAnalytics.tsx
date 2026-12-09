import { useState, useEffect, useCallback, useMemo } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import {
  CalendarCheck,
  RefreshCw,
  Users,
  Coins,
  TrendingUp,
  AlertTriangle,
  ArrowUpRight,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { PageHeader, EmptyState } from './ui/page-shell'
import { ThemedEChart, type ChartThemeTokens, echarts } from './ui/echart-box'
import { StatCard } from './StatCard'
import { cn } from '../lib/utils'

interface CheckinOverview {
  total: number
  users: number
  quota_awarded: number
  today_count: number
  d7_count: number
  d30_count: number
  d30_quota: number
}

interface TrendPoint {
  checkin_date: string
  count: number
  quota_awarded: number
}

interface Freeloader {
  user_id: number
  username: string
  user_status: number
  checkin_count: number
  quota_awarded: number
  used_quota: number
  quota: number
  last_login_at: number
}

export function CheckinAnalytics() {
  const { showToast } = useToast()
  const { token } = useAuth()
  const { inspectUser } = useInspector()

  const [overview, setOverview] = useState<CheckinOverview | null>(null)
  const [trend, setTrend] = useState<TrendPoint[]>([])
  const [freeloaders, setFreeloaders] = useState<Freeloader[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [days, setDays] = useState(30)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchAll = useCallback(async () => {
    try {
      const [ovRes, trRes, flRes] = await Promise.all([
        fetch(`${apiUrl}/api/checkins/overview`, { headers: getAuthHeaders() }),
        fetch(`${apiUrl}/api/checkins/trend?days=${days}`, { headers: getAuthHeaders() }),
        fetch(`${apiUrl}/api/checkins/freeloaders?days=${days}&limit=50`, {
          headers: getAuthHeaders(),
        }),
      ])
      const [ov, tr, fl] = await Promise.all([ovRes.json(), trRes.json(), flRes.json()])
      if (ov.success) setOverview(ov.data)
      if (tr.success) setTrend(Array.isArray(tr.data) ? tr.data : [])
      if (fl.success) setFreeloaders(Array.isArray(fl.data) ? fl.data : [])
    } catch (error) {
      showToast('error', '获取签到数据失败')
      console.error('Failed to fetch checkin data:', error)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [apiUrl, getAuthHeaders, days, showToast])

  useEffect(() => {
    setLoading(true)
    void fetchAll()
  }, [fetchAll])

  const handleRefresh = () => {
    setRefreshing(true)
    void fetchAll()
  }

  const formatQuota = (q: number) => `$${((q || 0) / 500000).toFixed(2)}`
  const formatTs = (ts: number) => {
    if (!ts || ts <= 0) return '-'
    return new Date(ts * 1000).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const windowTotalCheckins = useMemo(
    () => trend.reduce((acc, t) => acc + (Number(t.count) || 0), 0),
    [trend]
  )
  const windowTotalQuota = useMemo(
    () => trend.reduce((acc, t) => acc + (Number(t.quota_awarded) || 0), 0),
    [trend]
  )
  const hasTrendActivity = useMemo(
    () => trend.some((t) => (Number(t.count) || 0) > 0 || (Number(t.quota_awarded) || 0) > 0),
    [trend]
  )

  const buildTrendOption = useCallback(
    (tokens: ChartThemeTokens, ec: typeof echarts) => {
      const labels = trend.map((t) =>
        t.checkin_date.length >= 10 ? t.checkin_date.slice(5) : t.checkin_date
      )
      const counts = trend.map((t) => Number(t.count) || 0)
      const quotas = trend.map((t) => Number(((Number(t.quota_awarded) || 0) / 500000).toFixed(4)))

      return {
        animationDuration: 300,
        grid: { top: 34, right: 48, bottom: 26, left: 48 },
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
            type: 'shadow',
            shadowStyle: {
              color: tokens.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.03)',
            },
          },
          formatter: (params: unknown) => {
            const items = Array.isArray(params) ? params : []
            if (items.length === 0) return ''
            const idx = (items[0] as { dataIndex?: number }).dataIndex ?? 0
            const pt = trend[idx]
            if (!pt) return ''
            const countVal = Number(pt.count) || 0
            const usdVal = ((Number(pt.quota_awarded) || 0) / 500000).toFixed(2)
            return `
              <div style="min-width:155px;font-family:inherit">
                <div style="font-size:11px;color:${tokens.axisText};margin-bottom:6px;font-weight:500">${pt.checkin_date}</div>
                <div style="display:flex;justify-content:space-between;gap:16px">
                  <span style="display:inline-flex;align-items:center;gap:6px"><span style="width:7px;height:7px;border-radius:2px;background:${tokens.primary}"></span>签到人数</span>
                  <span style="font-variant-numeric:tabular-nums;font-weight:600">${countVal.toLocaleString('zh-CN')} 人</span>
                </div>
                <div style="display:flex;justify-content:space-between;gap:16px;margin-top:4px">
                  <span style="display:inline-flex;align-items:center;gap:6px"><span style="width:7px;height:7px;border-radius:99px;background:${tokens.emerald}"></span>发放额度</span>
                  <span style="font-variant-numeric:tabular-nums;font-weight:600">$${usdVal}</span>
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
              formatter: (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`),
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
              formatter: (v: number) => `$${v >= 100 ? v.toFixed(0) : v.toFixed(1)}`,
            },
          },
        ],
        series: [
          {
            name: '签到人数',
            type: 'bar',
            yAxisIndex: 0,
            barMaxWidth: 20,
            itemStyle: {
              color: tokens.isDark ? 'rgba(129, 140, 248, 0.76)' : 'rgba(79, 70, 229, 0.8)',
              borderRadius: [3, 3, 0, 0],
            },
            emphasis: {
              itemStyle: { color: tokens.primary },
            },
            data: counts,
          },
          {
            name: '发放额度 ($)',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.3,
            symbol: 'circle',
            symbolSize: 5,
            showSymbol: trend.length <= 14,
            lineStyle: { width: 2, color: tokens.emerald },
            itemStyle: { color: tokens.emerald },
            areaStyle: {
              color: new ec.graphic.LinearGradient(0, 0, 0, 1, [
                {
                  offset: 0,
                  color: tokens.isDark ? 'rgba(52, 211, 153, 0.16)' : 'rgba(5, 150, 105, 0.12)',
                },
                { offset: 1, color: 'rgba(52, 211, 153, 0)' },
              ]),
            },
            data: quotas,
          },
        ],
      }
    },
    [trend]
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="签到分析"
        description="追踪每日签到活跃趋势、额度发放成本与高频零充值账户巡检"
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={cn(
                    'px-2.5 h-7 text-xs font-medium rounded transition-colors tabular-nums',
                    days === d
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  近 {d} 天
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="h-8 gap-1.5 text-xs"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              刷新
            </Button>
          </div>
        }
      />

      {/* Row 1: KPI Bento Cards */}
      {loading && !overview ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            title="今日签到人次"
            value={overview?.today_count ?? 0}
            subValue={`累计签到 ${(overview?.total ?? 0).toLocaleString('zh-CN')} 次`}
            icon={CalendarCheck}
            color="emerald"
          />
          <StatCard
            title="近 7 天签到"
            value={overview?.d7_count ?? 0}
            subValue={`近 30 天 ${(overview?.d30_count ?? 0).toLocaleString('zh-CN')} 次`}
            icon={TrendingUp}
            color="gray"
          />
          <StatCard
            title="参与签到用户"
            value={overview?.users ?? 0}
            subValue="历史去重独立用户"
            icon={Users}
            color="gray"
          />
          <StatCard
            title="累计发放额度"
            value={formatQuota(overview?.quota_awarded ?? 0)}
            subValue={`近 30 天发放 ${formatQuota(overview?.d30_quota ?? 0)}`}
            icon={Coins}
            color="amber"
          />
        </div>
      )}

      {/* Row 2: ECharts Dual-Axis Daily Trend */}
      <Card>
        <CardHeader className="pb-2 flex-row items-start justify-between space-y-0 gap-3 flex-wrap">
          <div>
            <CardTitle className="text-sm font-semibold">每日签到与额度发放趋势</CardTitle>
            <CardDescription className="mt-1">
              近 {days} 天每日签到人数与赠送额度双轴曲线
            </CardDescription>
          </div>
          <div className="flex items-center gap-4 text-right">
            <div>
              <div className="text-[11px] text-muted-foreground">窗口累计签到</div>
              <div className="text-sm font-semibold tabular-nums">
                {windowTotalCheckins.toLocaleString('zh-CN')} 次
              </div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">窗口发放成本</div>
              <div className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatQuota(windowTotalQuota)}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-2">
          {loading ? (
            <Skeleton className="h-[260px] w-full" />
          ) : trend.length === 0 || !hasTrendActivity ? (
            <EmptyState
              icon={CalendarCheck}
              title="窗口期内暂无签到记录"
              description="用户完成每日签到后，此处将展示签到人数与额度发放趋势"
              className="h-[250px] border-none bg-muted/20"
            />
          ) : (
            <ThemedEChart buildOption={buildTrendOption} height={270} />
          )}
        </CardContent>
      </Card>

      {/* Row 3: High-Frequency Zero-Topup Accounts */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-3 flex-row items-center justify-between space-y-0 gap-3">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              高频签到零充值账户巡检
            </CardTitle>
            <CardDescription className="mt-1">
              近 {days} 天内高频签到且历史从未充值的用户（点击用户名可打开右侧详情抽屉）
            </CardDescription>
          </div>
          {!loading && freeloaders.length > 0 && (
            <Badge variant="secondary" className="font-mono tabular-nums text-[11px]">
              {freeloaders.length} 人
            </Badge>
          )}
        </CardHeader>
        <CardContent className="p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={6} columns={7} />
            </div>
          ) : freeloaders.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Users}
                title="暂无高频零充值嫌疑账户"
                description="当前时间窗口内没有符合巡检阈值的账户"
                className="border-none bg-transparent py-6"
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>用户</TableHead>
                  <TableHead>账户状态</TableHead>
                  <TableHead className="text-right">窗口签到频次</TableHead>
                  <TableHead className="text-right">签到获赠额度</TableHead>
                  <TableHead className="text-right">历史已用额度</TableHead>
                  <TableHead className="text-right">当前账户余额</TableHead>
                  <TableHead className="text-right">最后登录</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {freeloaders.map((f) => {
                  const highFreq = Number(f.checkin_count) >= days * 0.9
                  return (
                    <TableRow key={f.user_id}>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => inspectUser(f.user_id, f.username || undefined)}
                          className="group inline-flex items-center gap-1.5 text-left"
                          title="点击查看用户详情抽屉"
                        >
                          <span className="font-medium text-foreground group-hover:text-primary transition-colors">
                            {f.username || `用户 #${f.user_id}`}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                            #{f.user_id}
                          </span>
                          <ArrowUpRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                        </button>
                      </TableCell>
                      <TableCell>
                        {f.user_status === 1 ? (
                          <Badge variant="success">正常</Badge>
                        ) : (
                          <Badge variant="destructive">封禁</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <span
                          className={cn(
                            'text-xs font-mono tabular-nums',
                            highFreq
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : 'text-foreground'
                          )}
                        >
                          {f.checkin_count} / {days}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400 font-medium">
                        {formatQuota(Number(f.quota_awarded) || 0)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                        {formatQuota(Number(f.used_quota) || 0)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                        {formatQuota(Number(f.quota) || 0)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                        {formatTs(f.last_login_at)}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
