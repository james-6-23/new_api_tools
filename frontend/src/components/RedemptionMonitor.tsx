import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import {
  ShieldAlert,
  RefreshCw,
  Radar,
  Settings2,
  Ticket,
  Users,
  Coins,
  BellRing,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Trash2,
  Loader2,
  Layers,
} from 'lucide-react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { EmptyState } from './ui/page-shell'
import { Select } from './ui/select'
import { ThemedEChart, type ChartThemeTokens } from './ui/echart-box'
import { StatCard } from './StatCard'
import { RedemptionMonitorSettings, type MonitorConfig } from './RedemptionMonitorSettings'
import { cn } from '../lib/utils'

interface MonitorStatus {
  last_scan_at: number
  last_scan_error: string
  last_alert_count: number
  last_duration_ms: number
  scanned_rows: number
}

interface TrendPoint {
  ts: number
  count: number
  users: number
  quota_usd: number
}

interface TopUser {
  user_id: number
  username: string
  count: number
  quota_usd: number
  first_time: number
  last_time: number
  batches: number
  peak_count: number
  flagged: boolean
}

interface TopBatch {
  name: string
  count: number
  users: number
  quota_usd: number
  last_time: number
}

interface RecentItem {
  id: number
  key: string
  name: string
  quota_usd: number
  redeemed_time: number
  user_id: number
  username: string
}

interface Overview {
  window_minutes: number
  bucket_seconds: number
  total_count: number
  total_quota_usd: number
  distinct_users: number
  distinct_batches: number
  truncated: boolean
  trend: TrendPoint[]
  top_users: TopUser[]
  top_batches: TopBatch[]
  recent: RecentItem[]
  user_rule_window: number
  user_rule_max: number
  monitor_enabled: boolean
  webhook_enabled: boolean
  status: MonitorStatus
}

interface AlertSample {
  id: number
  key: string
  name: string
  quota_usd: number
  redeemed_time: number
  user_id: number
  username: string
}

interface WebhookResult {
  channel_id: string
  name: string
  type: string
  status: 'sent' | 'failed'
  error?: string
}

interface MonitorAlert {
  id: string
  rule: string
  rule_label: string
  level: 'warning' | 'critical'
  title: string
  message: string
  user_id?: number
  username?: string
  batch_name?: string
  count: number
  quota_usd: number
  distinct_users: number
  threshold: string
  window_minutes: number
  first_time: number
  last_time: number
  created_at: number
  webhook_status: 'sent' | 'partial' | 'failed' | 'disabled'
  webhook_error?: string
  webhook_results?: WebhookResult[]
  samples: AlertSample[]
}

const WINDOWS = [
  { minutes: 30, label: '30 分钟' },
  { minutes: 60, label: '1 小时' },
  { minutes: 360, label: '6 小时' },
  { minutes: 1440, label: '24 小时' },
  { minutes: 10080, label: '7 天' },
]

const ALERT_PAGE_SIZE = 20

const formatUSD = (v: number) => `$${(Number(v) || 0).toFixed(2)}`

const formatTime = (ts: number, withDate = true) => {
  if (!ts || ts <= 0) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', {
    ...(withDate ? { month: '2-digit', day: '2-digit' } : {}),
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

const formatRelative = (ts: number) => {
  if (!ts) return '从未'
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts)
  if (diff < 60) return `${diff} 秒前`
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`
  return formatTime(ts)
}

function UserLink({
  userId,
  username,
  onClick,
}: {
  userId: number
  username?: string
  onClick: (id: number, name?: string) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onClick(userId, username || undefined)}
      className="group inline-flex items-center gap-1.5 text-left"
      title="点击查看用户详情"
    >
      <span className="font-medium text-foreground group-hover:text-primary transition-colors truncate max-w-[140px]">
        {username || `用户 #${userId}`}
      </span>
      <span className="text-[11px] text-muted-foreground font-mono tabular-nums">#{userId}</span>
      <ArrowUpRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
    </button>
  )
}

export function RedemptionMonitor() {
  const { showToast } = useToast()
  const { token } = useAuth()
  const { inspectUser } = useInspector()

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const [minutes, setMinutes] = useState(60)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [scanning, setScanning] = useState(false)

  const [config, setConfig] = useState<MonitorConfig | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)

  const [alerts, setAlerts] = useState<MonitorAlert[]>([])
  const [alertsTotal, setAlertsTotal] = useState(0)
  const [alerts24h, setAlerts24h] = useState(0)
  const [alertsLoading, setAlertsLoading] = useState(true)
  const [alertRule, setAlertRule] = useState('')
  const [alertPage, setAlertPage] = useState(0)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const fetchOverview = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/api/redemption-monitor/overview?minutes=${minutes}`, {
        headers: getAuthHeaders(),
      }).then((r) => r.json())
      if (res.success) setOverview(res.data)
      else showToast('error', res.error?.message || '获取兑换概览失败')
    } catch {
      showToast('error', '获取兑换概览失败')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [apiUrl, getAuthHeaders, minutes, showToast])

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/api/redemption-monitor/config`, {
        headers: getAuthHeaders(),
      }).then((r) => r.json())
      if (res.success) {
        setConfig(res.data.config)
      }
    } catch {
      /* 配置加载失败不阻塞页面 */
    }
  }, [apiUrl, getAuthHeaders])

  const fetchAlerts = useCallback(async () => {
    setAlertsLoading(true)
    try {
      const params = new URLSearchParams({
        limit: String(ALERT_PAGE_SIZE),
        offset: String(alertPage * ALERT_PAGE_SIZE),
      })
      if (alertRule) params.set('rule', alertRule)
      const res = await fetch(`${apiUrl}/api/redemption-monitor/alerts?${params}`, {
        headers: getAuthHeaders(),
      }).then((r) => r.json())
      if (res.success) {
        setAlerts(res.data.items || [])
        setAlertsTotal(res.data.total || 0)
        setAlerts24h(res.data.last_24h || 0)
      }
    } catch {
      showToast('error', '获取告警记录失败')
    } finally {
      setAlertsLoading(false)
    }
  }, [apiUrl, getAuthHeaders, alertPage, alertRule, showToast])

  useEffect(() => {
    setLoading(true)
    void fetchOverview()
  }, [fetchOverview])

  useEffect(() => {
    void fetchConfig()
  }, [fetchConfig])

  useEffect(() => {
    void fetchAlerts()
  }, [fetchAlerts])

  // 页面停留时每 30 秒自动刷新概览与告警
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      void fetchOverview()
      void fetchAlerts()
    }, 30000)
    return () => window.clearInterval(timer)
  }, [fetchOverview, fetchAlerts])

  const handleRefresh = () => {
    setRefreshing(true)
    void fetchOverview()
    void fetchAlerts()
  }

  const handleScan = async () => {
    setScanning(true)
    try {
      const res = await fetch(`${apiUrl}/api/redemption-monitor/scan`, {
        method: 'POST',
        headers: getAuthHeaders(),
      }).then((r) => r.json())
      if (res.success) {
        const n = res.data.alerts?.length || 0
        const matched = res.data.matched || 0
        if (n > 0) showToast('error', `检测完成：新增 ${n} 条异常告警`)
        else if (matched > 0) showToast('info', `检测完成：命中 ${matched} 条规则，均在冷却期内，未重复告警`)
        else showToast('success', `检测完成：扫描 ${res.data.scanned_rows} 条兑换记录，未发现异常`)
        setAlertPage(0)
        void fetchAlerts()
        void fetchOverview()
      } else {
        showToast('error', res.error?.message || '检测失败')
      }
    } catch {
      showToast('error', '检测失败')
    } finally {
      setScanning(false)
    }
  }

  const handleClearAlerts = async () => {
    if (!window.confirm('确定清空全部兑换告警记录？冷却状态也会一并重置。')) return
    try {
      const res = await fetch(`${apiUrl}/api/redemption-monitor/alerts`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      }).then((r) => r.json())
      if (res.success) {
        showToast('success', '告警记录已清空')
        setAlertPage(0)
        void fetchAlerts()
      }
    } catch {
      showToast('error', '清空失败')
    }
  }

  const toggleExpand = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const trend = useMemo(() => overview?.trend ?? [], [overview])
  const hasTrend = trend.some((t) => t.count > 0)

  const buildTrendOption = useCallback(
    (tokens: ChartThemeTokens) => {
      const bucket = overview?.bucket_seconds ?? 60
      const showDate = (overview?.window_minutes ?? 60) > 1440
      const labels = trend.map((t) => {
        const d = new Date(t.ts * 1000)
        const hm = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
        return showDate ? `${d.getMonth() + 1}/${d.getDate()} ${hm}` : hm
      })
      return {
        animationDuration: 300,
        grid: { top: 30, right: 40, bottom: 26, left: 40 },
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
          textStyle: { color: tokens.tooltipText, fontSize: 12 },
          formatter: (params: unknown) => {
            const items = Array.isArray(params) ? params : []
            const idx = (items[0] as { dataIndex?: number } | undefined)?.dataIndex ?? 0
            const pt = trend[idx]
            if (!pt) return ''
            const start = new Date(pt.ts * 1000).toLocaleString('zh-CN')
            return `<div style="min-width:150px">
              <div style="font-size:11px;color:${tokens.axisText};margin-bottom:6px">${start}（${Math.round(bucket / 60)} 分钟）</div>
              <div style="display:flex;justify-content:space-between;gap:12px"><span>兑换次数</span><b>${pt.count}</b></div>
              <div style="display:flex;justify-content:space-between;gap:12px"><span>兑换用户</span><b>${pt.users}</b></div>
              <div style="display:flex;justify-content:space-between;gap:12px"><span>兑换额度</span><b>${formatUSD(pt.quota_usd)}</b></div>
            </div>`
          },
        },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: tokens.axisText, fontSize: 11, hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          minInterval: 1,
          splitNumber: 4,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: tokens.splitLine } },
          axisLabel: { color: tokens.axisText, fontSize: 11 },
        },
        series: [
          {
            name: '兑换次数',
            type: 'bar',
            barMaxWidth: 16,
            itemStyle: {
              color: tokens.isDark ? 'rgba(129, 140, 248, 0.76)' : 'rgba(79, 70, 229, 0.8)',
              borderRadius: [3, 3, 0, 0],
            },
            data: trend.map((t) => t.count),
          },
          {
            name: '兑换用户',
            type: 'line',
            smooth: 0.3,
            symbol: 'none',
            lineStyle: { width: 2, color: tokens.emerald },
            itemStyle: { color: tokens.emerald },
            data: trend.map((t) => t.users),
          },
        ],
      }
    },
    [trend, overview]
  )

  const status = overview?.status
  const monitorEnabled = config?.enabled ?? overview?.monitor_enabled ?? false
  const enabledChannels = (config?.webhooks ?? []).filter((w) => w.enabled)
  const webhookOn = enabledChannels.length > 0
  const alertPages = Math.max(1, Math.ceil(alertsTotal / ALERT_PAGE_SIZE))

  return (
    <div className="space-y-5">
      {/* 状态栏 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <Badge variant={monitorEnabled ? 'success' : 'secondary'} className="gap-1">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                monitorEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-muted-foreground/60'
              )}
            />
            {monitorEnabled ? `后台监控中 · 每 ${config?.scan_interval_seconds ?? 60} 秒` : '后台监控未开启'}
          </Badge>
          <Badge
            variant={webhookOn ? 'default' : 'outline'}
            title={webhookOn ? enabledChannels.map((w) => w.name).join('、') : undefined}
          >
            {webhookOn ? `推送渠道 ${enabledChannels.length} 个` : '未配置推送渠道'}
          </Badge>
          <span className="text-muted-foreground">
            上次检测：{formatRelative(status?.last_scan_at ?? 0)}
            {status?.last_scan_at ? ` · 扫描 ${status.scanned_rows} 条 · ${status.last_duration_ms}ms` : ''}
          </span>
          {status?.last_scan_error && (
            <span className="text-rose-600 dark:text-rose-400">检测出错：{status.last_scan_error}</span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
            {WINDOWS.map((w) => (
              <button
                key={w.minutes}
                type="button"
                onClick={() => setMinutes(w.minutes)}
                className={cn(
                  'px-2.5 h-7 text-xs font-medium rounded transition-colors tabular-nums',
                  minutes === w.minutes
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {w.label}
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
          <Button variant="outline" size="sm" onClick={handleScan} disabled={scanning} className="h-8 gap-1.5 text-xs">
            {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
            立即检测
          </Button>
          <Button
            size="sm"
            onClick={() => setSettingsOpen(true)}
            disabled={!config}
            className="h-8 gap-1.5 text-xs"
          >
            <Settings2 className="h-3.5 w-3.5" />
            规则与推送
          </Button>
        </div>
      </div>

      {/* KPI */}
      {loading && !overview ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            title="窗口兑换次数"
            value={overview?.total_count ?? 0}
            subValue={`涉及 ${overview?.distinct_batches ?? 0} 个批次${overview?.truncated ? '（已截断）' : ''}`}
            icon={Ticket}
            color="indigo"
          />
          <StatCard
            title="兑换用户数"
            value={overview?.distinct_users ?? 0}
            subValue="窗口内去重用户"
            icon={Users}
            color="gray"
          />
          <StatCard
            title="兑换额度"
            value={formatUSD(overview?.total_quota_usd ?? 0)}
            subValue="窗口内已到账额度"
            icon={Coins}
            color="amber"
          />
          <StatCard
            title="近 24h 告警"
            value={alerts24h}
            subValue={`累计保留 ${alertsTotal} 条`}
            icon={BellRing}
            color={alerts24h > 0 ? 'rose' : 'gray'}
          />
        </div>
      )}

      {/* 趋势 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">兑换节奏</CardTitle>
          <CardDescription className="mt-1">
            按 {Math.round((overview?.bucket_seconds ?? 60) / 60)} 分钟分桶的兑换次数与兑换用户数，尖峰即疑似集中兑换
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-2">
          {loading ? (
            <Skeleton className="h-[240px] w-full" />
          ) : !hasTrend ? (
            <EmptyState
              icon={Ticket}
              title="窗口期内暂无兑换"
              description="用户在 NewAPI 兑换兑换码后，此处会展示兑换节奏"
              className="h-[230px] border-none bg-muted/20"
            />
          ) : (
            <ThemedEChart buildOption={buildTrendOption} height={250} />
          )}
        </CardContent>
      </Card>

      {/* 排行 */}
      <div className="grid gap-5 xl:grid-cols-5">
        <Card className="overflow-hidden xl:col-span-3">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">用户兑换排行</CardTitle>
            <CardDescription className="mt-1">
              峰值 = 任意 {overview?.user_rule_window ?? 10} 分钟内的最多兑换次数，达到 {overview?.user_rule_max ?? 5}{' '}
              次标红
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
            {loading ? (
              <div className="p-4">
                <TableSkeleton rows={5} columns={5} />
              </div>
            ) : (overview?.top_users.length ?? 0) === 0 ? (
              <div className="p-6">
                <EmptyState icon={Users} title="暂无兑换用户" className="border-none bg-transparent py-6" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>用户</TableHead>
                    <TableHead className="text-right">兑换次数</TableHead>
                    <TableHead className="text-right">峰值</TableHead>
                    <TableHead className="text-right">额度</TableHead>
                    <TableHead className="text-right">批次数</TableHead>
                    <TableHead className="text-right">最近兑换</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview!.top_users.map((u) => (
                    <TableRow key={u.user_id}>
                      <TableCell>
                        <UserLink userId={u.user_id} username={u.username} onClick={inspectUser} />
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">{u.count}</TableCell>
                      <TableCell className="text-right">
                        <span
                          className={cn(
                            'font-mono text-xs tabular-nums',
                            u.flagged ? 'text-rose-600 dark:text-rose-400 font-semibold' : 'text-muted-foreground'
                          )}
                        >
                          {u.peak_count}
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400">
                        {formatUSD(u.quota_usd)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {u.batches}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                        {formatTime(u.last_time)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden xl:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">批次兑换排行</CardTitle>
            <CardDescription className="mt-1">同名批次被多人集中兑换时需警惕兑换码泄露</CardDescription>
          </CardHeader>
          <CardContent className="p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
            {loading ? (
              <div className="p-4">
                <TableSkeleton rows={5} columns={3} />
              </div>
            ) : (overview?.top_batches.length ?? 0) === 0 ? (
              <div className="p-6">
                <EmptyState icon={Layers} title="暂无批次数据" className="border-none bg-transparent py-6" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>批次名称</TableHead>
                    <TableHead className="text-right whitespace-nowrap">次数</TableHead>
                    <TableHead className="text-right">用户</TableHead>
                    <TableHead className="text-right">额度</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overview!.top_batches.map((b) => (
                    <TableRow key={b.name || '__empty'}>
                      <TableCell className="max-w-[160px] truncate" title={b.name}>
                        {b.name || <span className="text-muted-foreground">(未命名)</span>}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">{b.count}</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                        {b.users}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400">
                        {formatUSD(b.quota_usd)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 告警记录 */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-3 flex-row items-center justify-between space-y-0 gap-3 flex-wrap">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              异常告警记录
            </CardTitle>
            <CardDescription className="mt-1">
              命中规则的兑换行为（同一对象在冷却期内只记录一次），点击行查看命中的兑换明细
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={alertRule}
              onChange={(e) => {
                setAlertRule(e.target.value)
                setAlertPage(0)
              }}
              className="h-8 w-[150px] text-xs"
            >
              <option value="">全部规则</option>
              <option value="user_burst">单用户高频兑换</option>
              <option value="user_quota">单用户大额兑换</option>
              <option value="batch_burst">批次集中兑换</option>
              <option value="global_burst">全站兑换突增</option>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={handleClearAlerts}
              disabled={alertsTotal === 0}
              className="h-8 gap-1.5 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
          {alertsLoading && alerts.length === 0 ? (
            <div className="p-4">
              <TableSkeleton rows={4} columns={6} />
            </div>
          ) : alerts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={ShieldAlert}
                title="暂无异常告警"
                description={
                  monitorEnabled
                    ? '后台监控运行中，命中规则后将在此记录并推送到已启用的渠道'
                    : '开启后台监控后自动检测，也可以点击「立即检测」手动执行一次'
                }
                className="border-none bg-transparent py-6"
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>级别 / 规则</TableHead>
                  <TableHead>告警内容</TableHead>
                  <TableHead className="text-right whitespace-nowrap">次数</TableHead>
                  <TableHead className="text-right">额度</TableHead>
                  <TableHead>推送</TableHead>
                  <TableHead className="text-right">时间</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.map((a) => {
                  const isOpen = expanded.has(a.id)
                  return (
                    <Fragment key={a.id}>
                      <TableRow className="cursor-pointer" onClick={() => toggleExpand(a.id)}>
                        <TableCell className="text-muted-foreground">
                          {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1 items-start">
                            <Badge variant={a.level === 'critical' ? 'destructive' : 'warning'}>
                              {a.level === 'critical' ? '严重' : '警告'}
                            </Badge>
                            <span className="text-[11px] text-muted-foreground whitespace-nowrap">{a.rule_label}</span>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[420px]">
                          <div className="text-sm font-medium truncate" title={a.title}>
                            {a.title}
                          </div>
                          <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{a.message}</div>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">{a.count}</TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400">
                          {formatUSD(a.quota_usd)}
                        </TableCell>
                        <TableCell>
                          {a.webhook_status === 'sent' ? (
                            <Badge variant="success">已推送</Badge>
                          ) : a.webhook_status === 'partial' ? (
                            <Badge variant="warning" title={a.webhook_error}>
                              部分失败
                            </Badge>
                          ) : a.webhook_status === 'failed' ? (
                            <Badge variant="destructive" title={a.webhook_error}>
                              失败
                            </Badge>
                          ) : (
                            <Badge variant="outline">未推送</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatTime(a.created_at)}
                        </TableCell>
                      </TableRow>
                      {isOpen && (
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          <TableCell />
                          <TableCell colSpan={6} className="py-3">
                            <div className="space-y-2">
                              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                                <span>阈值：{a.threshold}</span>
                                <span>
                                  命中区间：{formatTime(a.first_time)} ~ {formatTime(a.last_time, false)}
                                </span>
                                <span>涉及用户：{a.distinct_users}</span>
                                {a.batch_name !== undefined && a.rule === 'batch_burst' && (
                                  <span>批次：{a.batch_name || '(未命名)'}</span>
                                )}
                                {a.user_id ? (
                                  <span className="inline-flex items-center gap-1">
                                    用户：
                                    <UserLink userId={a.user_id} username={a.username} onClick={inspectUser} />
                                  </span>
                                ) : null}
                              </div>
                              {a.webhook_results && a.webhook_results.length > 0 ? (
                                <div className="flex flex-col gap-1 text-xs">
                                  {a.webhook_results.map((r) => (
                                    <div key={r.channel_id || r.name} className="flex items-start gap-2">
                                      <Badge variant={r.status === 'sent' ? 'success' : 'destructive'} className="shrink-0">
                                        {r.status === 'sent' ? '已推送' : '失败'}
                                      </Badge>
                                      <span className="text-foreground shrink-0">{r.name}</span>
                                      {r.error && (
                                        <span className="text-rose-600 dark:text-rose-400 break-all">{r.error}</span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                a.webhook_status === 'failed' &&
                                a.webhook_error && (
                                  <div className="text-xs text-rose-600 dark:text-rose-400 break-all">
                                    推送失败原因：{a.webhook_error}
                                  </div>
                                )
                              )}
                              {a.samples?.length > 0 && (
                                <div className="rounded-md border border-border bg-card overflow-hidden">
                                  <table className="w-full text-xs">
                                    <thead className="bg-muted/50 text-muted-foreground">
                                      <tr>
                                        <th className="text-left font-medium px-3 py-1.5">兑换时间</th>
                                        <th className="text-left font-medium px-3 py-1.5">用户</th>
                                        <th className="text-left font-medium px-3 py-1.5">兑换码</th>
                                        <th className="text-left font-medium px-3 py-1.5">批次</th>
                                        <th className="text-right font-medium px-3 py-1.5">额度</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {a.samples.map((s) => (
                                        <tr key={s.id} className="border-t border-border">
                                          <td className="px-3 py-1.5 tabular-nums whitespace-nowrap">
                                            {formatTime(s.redeemed_time)}
                                          </td>
                                          <td className="px-3 py-1.5">
                                            <UserLink userId={s.user_id} username={s.username} onClick={inspectUser} />
                                          </td>
                                          <td className="px-3 py-1.5 font-mono">{s.key}</td>
                                          <td className="px-3 py-1.5 max-w-[160px] truncate">{s.name || '-'}</td>
                                          <td className="px-3 py-1.5 text-right font-mono tabular-nums">
                                            {formatUSD(s.quota_usd)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  {a.count > a.samples.length && (
                                    <div className="px-3 py-1.5 text-[11px] text-muted-foreground border-t border-border">
                                      仅展示最近 {a.samples.length} 条，共 {a.count} 条
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
          )}
          {alertsTotal > ALERT_PAGE_SIZE && (
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-border text-xs text-muted-foreground">
              <span>
                共 {alertsTotal} 条 · 第 {alertPage + 1} / {alertPages} 页
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={alertPage === 0}
                  onClick={() => setAlertPage((p) => Math.max(0, p - 1))}
                >
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  disabled={alertPage + 1 >= alertPages}
                  onClick={() => setAlertPage((p) => p + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 最近兑换流水 */}
      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">最近兑换流水</CardTitle>
          <CardDescription className="mt-1">窗口内最新 20 条兑换（兑换码已脱敏）</CardDescription>
        </CardHeader>
        <CardContent className="p-0 border-t border-border [&>div]:border-0 [&>div]:rounded-none">
          {loading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : (overview?.recent.length ?? 0) === 0 ? (
            <div className="p-6">
              <EmptyState icon={Ticket} title="暂无兑换记录" className="border-none bg-transparent py-6" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>兑换时间</TableHead>
                  <TableHead>用户</TableHead>
                  <TableHead>兑换码</TableHead>
                  <TableHead>批次</TableHead>
                  <TableHead className="text-right">额度</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overview!.recent.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs tabular-nums whitespace-nowrap">{formatTime(r.redeemed_time)}</TableCell>
                    <TableCell>
                      <UserLink userId={r.user_id} username={r.username} onClick={inspectUser} />
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.key}</TableCell>
                    <TableCell className="max-w-[200px] truncate text-xs" title={r.name}>
                      {r.name || '-'}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400">
                      {formatUSD(r.quota_usd)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <RedemptionMonitorSettings
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        config={config}
        apiUrl={apiUrl}
        getAuthHeaders={getAuthHeaders}
        onSaved={() => {
          void fetchConfig()
          void fetchOverview()
        }}
      />
    </div>
  )
}
