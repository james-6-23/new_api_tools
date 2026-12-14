import { useState, useEffect, useCallback, useMemo } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import {
  Server,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Wallet,
  Activity,
  Search,
  Box,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { PageHeader, FilterToolbar, EmptyState } from './ui/page-shell'
import { ThemedEChart, ChartThemeTokens } from './ui/echart-box'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'
import { StatCard } from './StatCard'
import { cn } from '../lib/utils'

interface ChannelRecord {
  id: number
  name: string
  type: number
  status: number
  priority: number
  weight: number
  balance: number
  balance_updated_time: number
  response_time: number
  test_time: number
  used_quota: number
  group: string
  tag: string
  model_count: number
  created_time: number
}

interface ChannelLogStat {
  channel_id: number
  total: number
  errors: number
  avg_use_time: number | null
}

interface ModelHealth {
  model_name: string
  total: number
  errors: number
  empty_count: number
  avg_use_time: number | null
  max_use_time: number | null
  bucket_fast: number
  bucket_mid: number
  bucket_slow: number
  bucket_very_slow: number
}

interface ErrorAnalysis {
  categories: Record<string, number>
  samples: {
    created_at: number
    model_name: string
    channel_id: number
    username: string
    content: string
    category: string
  }[]
  sampled: number
}

interface SinglePointModel {
  model: string
  channel_id: number
  channel_name: string
  /** 该模型在唯一支撑渠道上覆盖的分组（后端已按模型去重） */
  groups?: string[]
  /** 旧版后端字段：每个分组一行 */
  group?: string
}

interface SinglePointChannel {
  channel_id: number
  channel_name: string
  groups: string[]
  models: { model: string; groups: string[] }[]
}

const SPOF_COLLAPSED_CHANNELS = 6

type ChannelSortKey = 'default' | 'requests_desc' | 'err_rate_desc' | 'balance_asc'

const CATEGORY_LABELS: Record<
  string,
  { label: string; variant: 'warning' | 'destructive' | 'secondary' | 'outline' }
> = {
  rate_limit: { label: '限流 429', variant: 'warning' },
  auth: { label: '认证失败', variant: 'destructive' },
  timeout: { label: '请求超时', variant: 'warning' },
  upstream: { label: '上游 5xx', variant: 'destructive' },
  quota: { label: '额度不足', variant: 'outline' },
  other: { label: '其他异常', variant: 'secondary' },
}

const WINDOW_OPTIONS = [
  { hours: 24, label: '24h', fullLabel: '近 24 小时' },
  { hours: 72, label: '3天', fullLabel: '近 3 天' },
  { hours: 168, label: '7天', fullLabel: '近 7 天' },
] as const

export function ChannelMonitor() {
  const { showToast } = useToast()
  const { token } = useAuth()

  const [channels, setChannels] = useState<ChannelRecord[]>([])
  const [logStats, setLogStats] = useState<Map<number, ChannelLogStat>>(new Map())
  const [modelHealth, setModelHealth] = useState<ModelHealth[]>([])
  const [errorAnalysis, setErrorAnalysis] = useState<ErrorAnalysis | null>(null)
  const [singlePoint, setSinglePoint] = useState<SinglePointModel[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [hours, setHours] = useState(24)

  // Client-side filters for Channel table & Error samples
  const [channelSearch, setChannelSearch] = useState('')
  const [channelStatusFilter, setChannelStatusFilter] = useState<'all' | 'active' | 'disabled'>('all')
  const [channelSort, setChannelSort] = useState<ChannelSortKey>('default')
  const [errorCategoryFilter, setErrorCategoryFilter] = useState<string>('all')
  const [spofExpanded, setSpofExpanded] = useState(false)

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
      const [chRes, lsRes, mhRes, eaRes, amRes] = await Promise.all([
        fetch(`${apiUrl}/api/channels/overview`, { headers: getAuthHeaders() }),
        fetch(`${apiUrl}/api/channels/log-stats?hours=${hours}`, { headers: getAuthHeaders() }),
        fetch(`${apiUrl}/api/channels/model-health?hours=${hours}`, { headers: getAuthHeaders() }),
        fetch(`${apiUrl}/api/channels/error-analysis?hours=${hours}`, { headers: getAuthHeaders() }),
        fetch(`${apiUrl}/api/channels/ability-matrix`, { headers: getAuthHeaders() }),
      ])
      const [ch, ls, mh, ea, am] = await Promise.all([
        chRes.json(),
        lsRes.json(),
        mhRes.json(),
        eaRes.json(),
        amRes.json(),
      ])
      if (ch.success) setChannels(ch.data || [])
      if (ls.success) {
        const m = new Map<number, ChannelLogStat>()
        for (const s of ls.data || []) m.set(s.channel_id, s)
        setLogStats(m)
      }
      if (mh.success) setModelHealth(mh.data || [])
      if (ea.success) setErrorAnalysis(ea.data)
      if (am.success) setSinglePoint(am.data?.single_point_models || [])
    } catch (error) {
      showToast('error', '获取渠道数据失败')
      console.error('Failed to fetch channel data:', error)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [apiUrl, getAuthHeaders, hours, showToast])

  useEffect(() => {
    setLoading(true)
    fetchAll()
  }, [fetchAll])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchAll()
  }

  const formatQuota = (q: number) => `$${((Number(q) || 0) / 500000).toFixed(2)}`
  const formatTs = (ts: number) => {
    if (!ts || ts <= 0) return '-'
    return new Date(ts * 1000).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const statusBadge = (s: number) => {
    if (s === 1) return <Badge variant="success">启用</Badge>
    if (s === 2) return <Badge variant="secondary">手动禁用</Badge>
    if (s === 3) return <Badge variant="destructive">自动禁用</Badge>
    return <Badge variant="secondary">未知({s})</Badge>
  }

  const totals = useMemo(() => {
    const active = channels.filter((c) => c.status === 1).length
    const balance = channels.reduce((s, c) => s + (Number(c.balance) || 0), 0)
    let reqs = 0
    let errs = 0
    logStats.forEach((s) => {
      reqs += Number(s.total) || 0
      errs += Number(s.errors) || 0
    })
    return {
      active,
      disabled: Math.max(0, channels.length - active),
      balance,
      reqs,
      errs,
      errRate: reqs > 0 ? (errs / reqs) * 100 : 0,
    }
  }, [channels, logStats])

  // 单点模型按渠道聚合；同时兼容旧版后端“每个分组一行”的返回，按 模型+渠道 去重
  const singlePointByChannel = useMemo<SinglePointChannel[]>(() => {
    const byChannel = new Map<number, { name: string; models: Map<string, Set<string>> }>()
    for (const m of singlePoint) {
      const cid = Number(m.channel_id) || 0
      let ch = byChannel.get(cid)
      if (!ch) {
        ch = { name: m.channel_name || '', models: new Map() }
        byChannel.set(cid, ch)
      }
      let groups = ch.models.get(m.model)
      if (!groups) {
        groups = new Set()
        ch.models.set(m.model, groups)
      }
      for (const g of m.groups ?? (m.group ? [m.group] : [])) {
        if (g) groups.add(g)
      }
    }
    return Array.from(byChannel.entries())
      .map(([channel_id, ch]) => {
        const union = new Set<string>()
        const models = Array.from(ch.models.entries())
          .map(([model, gs]) => {
            gs.forEach((g) => union.add(g))
            return { model, groups: Array.from(gs).sort() }
          })
          .sort((a, b) => a.model.localeCompare(b.model))
        return { channel_id, channel_name: ch.name, groups: Array.from(union).sort(), models }
      })
      .sort((a, b) => b.models.length - a.models.length || a.channel_id - b.channel_id)
  }, [singlePoint])

  const singlePointModelCount = useMemo(
    () => singlePointByChannel.reduce((n, c) => n + c.models.length, 0),
    [singlePointByChannel]
  )

  const errRateOf = useCallback(
    (id: number) => {
      const s = logStats.get(id)
      if (!s || !s.total) return null
      return (Number(s.errors) / Number(s.total)) * 100
    },
    [logStats]
  )

  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase()
    const list = channels.filter((c) => {
      if (channelStatusFilter === 'active' && c.status !== 1) return false
      if (channelStatusFilter === 'disabled' && c.status === 1) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        String(c.id).includes(q) ||
        (c.group || '').toLowerCase().includes(q) ||
        (c.tag || '').toLowerCase().includes(q)
      )
    })

    if (channelSort !== 'default') {
      list.sort((a, b) => {
        if (channelSort === 'requests_desc') {
          const ra = Number(logStats.get(a.id)?.total || 0)
          const rb = Number(logStats.get(b.id)?.total || 0)
          return rb - ra
        }
        if (channelSort === 'err_rate_desc') {
          const ea = errRateOf(a.id) ?? -1
          const eb = errRateOf(b.id) ?? -1
          return eb - ea
        }
        if (channelSort === 'balance_asc') {
          return Number(a.balance || 0) - Number(b.balance || 0)
        }
        return 0
      })
    }
    return list
  }, [channels, channelSearch, channelStatusFilter, channelSort, logStats, errRateOf])

  const sortedErrorCategories = useMemo(() => {
    if (!errorAnalysis?.categories) return []
    return Object.entries(errorAnalysis.categories).sort((a, b) => b[1] - a[1])
  }, [errorAnalysis])

  const filteredErrorSamples = useMemo(() => {
    if (!errorAnalysis?.samples) return []
    const base =
      errorCategoryFilter === 'all'
        ? errorAnalysis.samples
        : errorAnalysis.samples.filter((s) => s.category === errorCategoryFilter)
    return base.slice(0, 50)
  }, [errorAnalysis, errorCategoryFilter])

  const buildErrorChartOption = useCallback(
    (tokens: ChartThemeTokens) => {
      const items = [...sortedErrorCategories].reverse()
      const labels = items.map(
        ([cat]) => (CATEGORY_LABELS[cat] || CATEGORY_LABELS.other).label
      )
      const values = items.map(([cat, count]) => ({
        value: count,
        itemStyle: {
          color:
            cat === 'auth' || cat === 'upstream'
              ? tokens.rose
              : cat === 'rate_limit' || cat === 'timeout'
                ? tokens.amber
                : tokens.primary,
          borderRadius: [0, 4, 4, 0],
        },
      }))

      return {
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          backgroundColor: tokens.tooltipBg,
          borderColor: tokens.tooltipBorder,
          textStyle: { color: tokens.tooltipText, fontSize: 12 },
        },
        grid: { left: 8, right: 20, top: 8, bottom: 8, containLabel: true },
        xAxis: {
          type: 'value',
          minInterval: 1,
          axisLabel: { color: tokens.axisText, fontSize: 11 },
          splitLine: { lineStyle: { color: tokens.splitLine } },
        },
        yAxis: {
          type: 'category',
          data: labels,
          axisLabel: { color: tokens.axisText, fontSize: 11 },
          axisLine: { lineStyle: { color: tokens.splitLine } },
          axisTick: { show: false },
        },
        series: [
          {
            name: '样本数',
            type: 'bar',
            barMaxWidth: 18,
            data: values,
          },
        ],
      }
    },
    [sortedErrorCategories]
  )

  const currentWindowLabel =
    WINDOW_OPTIONS.find((w) => w.hours === hours)?.fullLabel || `近 ${hours} 小时`

  if (loading && channels.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-32" />
            <Skeleton className="h-8 w-20" />
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {Array.from({ length:  5 }).map((_, i) => (
            <Skeleton key={i} className="h-[76px]" />
          ))}
        </div>
        <TableSkeleton rows={7} columns={8} />
        <TableSkeleton rows={5} columns={6} />
      </div>
    )
  }

  const hasChannelFilters = Boolean(
    channelSearch || channelStatusFilter !== 'all' || channelSort !== 'default'
  )

  return (
    <div className="space-y-5">
      {/* ── Page Header ── */}
      <PageHeader
        title="渠道监控"
        description="上游渠道余额、测速延迟、模型健康度与异常样本只读巡检（不读取渠道密钥）"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt.hours}
                  type="button"
                  onClick={() => setHours(opt.hours)}
                  className={cn(
                    'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                    hours === opt.hours
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
              className="h-8 gap-1.5 text-xs"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              刷新
            </Button>
          </div>
        }
      />

      {/* ── KPI Row (compact) ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <StatCard
          variant="compact"
          title="渠道总数"
          value={channels.length}
          subValue={totals.disabled > 0 ? `${totals.disabled} 个已禁用` : '全部在线'}
          icon={Server}
          color="indigo"
          className={cn(channelStatusFilter === 'disabled' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
          onClick={() =>
            setChannelStatusFilter((prev) => (prev === 'disabled' ? 'all' : 'disabled'))
          }
        />
        <StatCard
          variant="compact"
          title="启用渠道"
          value={totals.active}
          subValue={`${currentWindowLabel}请求 ${totals.reqs.toLocaleString('zh-CN')}`}
          icon={CheckCircle2}
          color={channels.length > 0 && totals.active === 0 ? 'red' : 'emerald'}
          className={cn(channelStatusFilter === 'active' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
          onClick={() =>
            setChannelStatusFilter((prev) => (prev === 'active' ? 'all' : 'active'))
          }
        />
        <StatCard
          variant="compact"
          title="账户余额合计"
          value={`$${totals.balance.toFixed(2)}`}
          subValue="已上报余额渠道汇总"
          icon={Wallet}
          color="sky"
        />
        <StatCard
          variant="compact"
          title="窗口错误率"
          value={`${totals.errRate.toFixed(2)}%`}
          subValue={`异常 ${totals.errs.toLocaleString('zh-CN')} / 总计 ${totals.reqs.toLocaleString('zh-CN')}`}
          icon={Activity}
          color={totals.errRate > 5 ? 'red' : totals.errRate > 1 ? 'amber' : 'emerald'}
        />
        <StatCard
          variant="compact"
          title="单点风险模型"
          value={singlePointModelCount}
          subValue={
            singlePointModelCount > 0
              ? `分布于 ${singlePointByChannel.length} 个渠道`
              : '所有模型均有冗余渠道'
          }
          icon={AlertTriangle}
          color={singlePointModelCount > 0 ? 'amber' : 'emerald'}
          className="col-span-2 md:col-span-1"
        />
      </div>

      {/* ── Single-Point Risk Callout ── */}
      {singlePointByChannel.length > 0 && (
        <Card className="overflow-hidden border-amber-500/30">
          <CardHeader className="py-3 px-4 border-b border-amber-500/20 bg-amber-500/[0.06] flex-row items-center justify-between space-y-0 gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <CardTitle className="text-sm font-semibold text-foreground">
                单点故障风险模型
              </CardTitle>
              <Badge variant="warning" className="text-[11px] font-normal tabular-nums">
                {singlePointModelCount} 个模型仅由 1 个启用渠道支撑
              </Badge>
            </div>
            <span className="text-[11px] text-muted-foreground">
              该渠道故障时，下列模型在对应分组内将不可用
            </span>
          </CardHeader>
          <CardContent className="p-3">
            <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-2.5">
              {(spofExpanded
                ? singlePointByChannel
                : singlePointByChannel.slice(0, SPOF_COLLAPSED_CHANNELS)
              ).map((ch) => {
                const label = ch.channel_name || `渠道 #${ch.channel_id}`
                return (
                  <div
                    key={ch.channel_id}
                    className="min-w-0 rounded-lg border border-border bg-card/70 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setChannelSearch(ch.channel_name || String(ch.channel_id))}
                        className="flex items-center gap-1.5 min-w-0 text-left group/ch"
                        title="在下方渠道列表中定位该渠道"
                      >
                        <span className="text-sm font-medium text-foreground truncate group-hover/ch:underline">
                          {label}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground tabular-nums shrink-0">
                          #{ch.channel_id}
                        </span>
                      </button>
                      <span className="text-[11px] text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                        {ch.models.length} 个模型
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {ch.models.map((m) => {
                        const partial =
                          m.groups.length > 0 && m.groups.length < ch.groups.length
                        return (
                          <span
                            key={m.model}
                            className="inline-flex items-center gap-1 max-w-full rounded-md border border-amber-500/25 bg-amber-500/[0.06] px-1.5 py-0.5 text-[11px]"
                            title={`分组: ${m.groups.join(', ') || '-'}`}
                          >
                            <code className="font-mono text-foreground truncate">{m.model}</code>
                            {partial && (
                              <span className="text-muted-foreground shrink-0">
                                · {m.groups.join('/')}
                              </span>
                            )}
                          </span>
                        )
                      })}
                    </div>

                    {ch.groups.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap text-[11px] text-muted-foreground">
                        <span>影响分组</span>
                        {ch.groups.map((g) => (
                          <span
                            key={g}
                            className="rounded border border-border bg-muted/50 px-1 font-mono"
                          >
                            {g}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {singlePointByChannel.length > SPOF_COLLAPSED_CHANNELS && (
              <div className="pt-2.5 flex justify-center">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSpofExpanded((v) => !v)}
                  className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
                >
                  {spofExpanded ? (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      收起
                    </>
                  ) : (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      展开全部 {singlePointByChannel.length} 个渠道
                    </>
                  )}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Channels Table Section ── */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">渠道实例列表</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              包含优先级、权重、余额测速及 {currentWindowLabel} 调用错误率统计
            </p>
          </div>
        </div>

        <FilterToolbar
          rightSlot={
            <div className="flex items-center gap-2">
              {hasChannelFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setChannelSearch('')
                    setChannelStatusFilter('all')
                    setChannelSort('default')
                  }}
                  className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5 mr-1" />
                  重置
                </Button>
              )}
              <span className="text-xs text-muted-foreground tabular-nums">
                显示 <strong className="font-medium text-foreground">{filteredChannels.length}</strong> /{' '}
                {channels.length}
              </span>
            </div>
          }
        >
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              type="text"
              value={channelSearch}
              onChange={(e) => setChannelSearch(e.target.value)}
              placeholder="搜索名称 / ID / 分组 / 标签..."
              className="h-8 pl-8 text-xs"
            />
          </div>

          <Select
            value={channelStatusFilter}
            onChange={(e) =>
              setChannelStatusFilter(e.target.value as 'all' | 'active' | 'disabled')
            }
            className="h-8 w-32 text-xs"
          >
            <option value="all">全部状态</option>
            <option value="active">仅启用</option>
            <option value="disabled">已禁用</option>
          </Select>

          <Select
            value={channelSort}
            onChange={(e) => setChannelSort(e.target.value as ChannelSortKey)}
            className="h-8 w-40 text-xs"
          >
            <option value="default">默认排序</option>
            <option value="requests_desc">窗口请求量 (高→低)</option>
            <option value="err_rate_desc">窗口错误率 (高→低)</option>
            <option value="balance_asc">账户余额 (低→高)</option>
          </Select>
        </FilterToolbar>

        {channels.length === 0 ? (
          <EmptyState
            icon={Server}
            title="暂无上游渠道"
            description="请先在 NewAPI 管理台配置并添加上游模型渠道"
          />
        ) : filteredChannels.length === 0 ? (
          <EmptyState
            icon={Server}
            title="没有符合筛选条件的渠道"
            description="请尝试清除搜索关键字或状态过滤条件"
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setChannelSearch('')
                  setChannelStatusFilter('all')
                }}
              >
                清除筛选
              </Button>
            }
          />
        ) : (
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow>
                <TableHead>渠道</TableHead>
                <TableHead className="w-[88px]">状态</TableHead>
                <TableHead>分组</TableHead>
                <TableHead className="text-right whitespace-nowrap" title="优先级 / 权重">
                  优先级 · 权重
                </TableHead>
                <TableHead className="text-right whitespace-nowrap">余额</TableHead>
                <TableHead className="text-right whitespace-nowrap">测速延迟</TableHead>
                <TableHead className="text-right whitespace-nowrap">累计已用</TableHead>
                <TableHead className="text-right whitespace-nowrap" title={`${currentWindowLabel}请求量 / 成功请求平均耗时`}>
                  窗口请求
                </TableHead>
                <TableHead className="text-right w-[110px]">错误率</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredChannels.map((c) => {
                const stat = logStats.get(c.id)
                const er = errRateOf(c.id)
                const bal = Number(c.balance) || 0
                const groups = (c.group || 'default')
                  .split(',')
                  .map((g) => g.trim())
                  .filter(Boolean)

                return (
                  <TableRow key={c.id}>
                    <TableCell className="max-w-[240px]">
                      <div className="min-w-0 space-y-0.5" title={c.name}>
                        <div className="font-medium text-sm text-foreground truncate">
                          {c.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
                          <span className="font-mono tabular-nums shrink-0">#{c.id}</span>
                          <span className="shrink-0">· {c.model_count} 个模型</span>
                          {c.tag && (
                            <span className="truncate" title={c.tag}>
                              · {c.tag}
                            </span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{statusBadge(c.status)}</TableCell>
                    <TableCell className="max-w-[200px]">
                      <div className="flex items-center gap-1 whitespace-nowrap" title={groups.join(', ')}>
                        {groups.slice(0, 2).map((g) => (
                          <span
                            key={g}
                            className="rounded border border-border bg-muted/50 px-1 text-[11px] font-mono text-muted-foreground"
                          >
                            {g}
                          </span>
                        ))}
                        {groups.length > 2 && (
                          <span className="text-[11px] text-muted-foreground">
                            +{groups.length - 2}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground font-mono tabular-nums whitespace-nowrap">
                      {c.priority} · {c.weight}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex flex-col items-end text-xs tabular-nums">
                        <span
                          className={cn(
                            'font-mono font-medium',
                            bal <= 0
                              ? 'text-muted-foreground'
                              : bal < 5
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          ${bal.toFixed(2)}
                        </span>
                        {c.balance_updated_time > 0 && (
                          <span className="text-[10px] text-muted-foreground">
                            {formatTs(c.balance_updated_time)}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex flex-col items-end text-xs tabular-nums">
                        <span
                          className={cn(
                            'font-mono',
                            c.response_time > 5000
                              ? 'text-amber-600 dark:text-amber-400 font-medium'
                              : 'text-foreground'
                          )}
                        >
                          {c.response_time > 0
                            ? `${(c.response_time / 1000).toFixed(2)}s`
                            : '-'}
                        </span>
                        {c.test_time > 0 && (
                          <span className="text-[10px] text-muted-foreground">
                            {formatTs(c.test_time)}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs font-mono tabular-nums whitespace-nowrap">
                      {formatQuota(c.used_quota)}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="flex flex-col items-end text-xs tabular-nums">
                        <span className="font-mono text-foreground">
                          {stat ? Number(stat.total).toLocaleString('zh-CN') : '-'}
                        </span>
                        {stat?.avg_use_time != null && (
                          <span className="text-[10px] text-muted-foreground" title="成功请求平均耗时">
                            均 {Number(stat.avg_use_time).toFixed(1)}s
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {er === null ? (
                        <span className="text-xs text-muted-foreground">-</span>
                      ) : (
                        <div className="flex flex-col items-end gap-1">
                          <span
                            className={cn(
                              'text-xs font-mono font-semibold',
                              er > 5
                                ? 'text-red-600 dark:text-red-400'
                                : er > 1
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            )}
                          >
                            {er.toFixed(1)}%
                          </span>
                          <div className="h-1 w-16 rounded-full bg-muted overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                er > 5 ? 'bg-red-500' : er > 1 ? 'bg-amber-500' : 'bg-emerald-500'
                              )}
                              style={{ width: `${Math.min(100, Math.max(er, er > 0 ? 4 : 0))}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* ── Model Health & Latency Distribution ── */}
      <Card>
        <CardHeader className="pb-3 flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold">
              模型健康与响应耗时分布（{currentWindowLabel}）
            </CardTitle>
            <CardDescription className="mt-1">
              聚合统计各模型错误率、空回复率与分段耗时占比
            </CardDescription>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              &lt;3s
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              3-10s
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              10-30s
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              &gt;30s
            </span>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {modelHealth.length === 0 ? (
            <EmptyState
              icon={Box}
              title="窗口期内暂无模型调用日志"
              description="产生模型调用后将在此自动呈现耗时分桶与错误率"
              className="py-10"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>模型名称</TableHead>
                  <TableHead className="text-right">请求数</TableHead>
                  <TableHead className="text-right">错误率</TableHead>
                  <TableHead className="text-right">空回复率</TableHead>
                  <TableHead className="text-right">平均 / 最大耗时</TableHead>
                  <TableHead className="min-w-[200px]">分段耗时分布</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {modelHealth.map((m) => {
                  const total = Number(m.total) || 0
                  const er = total > 0 ? (Number(m.errors) / total) * 100 : 0
                  const success = total - Number(m.errors)
                  const emptyRate =
                    success > 0 ? (Number(m.empty_count) / success) * 100 : 0
                  const buckets = [
                    Number(m.bucket_fast) || 0,
                    Number(m.bucket_mid) || 0,
                    Number(m.bucket_slow) || 0,
                    Number(m.bucket_very_slow) || 0,
                  ]
                  const bucketSum = buckets.reduce((a, b) => a + b, 0) || 1
                  const colors = [
                    'bg-emerald-500',
                    'bg-amber-500',
                    'bg-orange-500',
                    'bg-red-500',
                  ]

                  return (
                    <TableRow key={m.model_name}>
                      <TableCell
                        className="font-mono text-xs font-medium max-w-[220px] truncate"
                        title={m.model_name}
                      >
                        {m.model_name}
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono tabular-nums">
                        {total.toLocaleString('zh-CN')}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span
                          className={cn(
                            'text-xs font-mono font-semibold',
                            er > 5
                              ? 'text-red-600 dark:text-red-400'
                              : er > 1
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          )}
                        >
                          {er.toFixed(1)}%
                        </span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span
                          className={cn(
                            'text-xs font-mono',
                            emptyRate > 10
                              ? 'text-red-600 dark:text-red-400 font-semibold'
                              : emptyRate > 3
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-muted-foreground'
                          )}
                        >
                          {emptyRate.toFixed(1)}%
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-xs font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                        {m.avg_use_time != null
                          ? `${Number(m.avg_use_time).toFixed(1)}s`
                          : '-'}{' '}
                        /{' '}
                        {m.max_use_time != null ? `${Number(m.max_use_time)}s` : '-'}
                      </TableCell>
                      <TableCell>
                        <div
                          className="flex h-2 w-full max-w-[220px] rounded-full overflow-hidden bg-muted gap-[1px]"
                          title={`<3s: ${buckets[0]} · 3-10s: ${buckets[1]} · 10-30s: ${buckets[2]} · >30s: ${buckets[3]}`}
                        >
                          {buckets.map((b, i) =>
                            b > 0 ? (
                              <div
                                key={i}
                                className={colors[i]}
                                style={{ width: `${(b / bucketSum) * 100}%` }}
                              />
                            ) : null
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* ── Error Sample Analysis ── */}
      <Card>
        <CardHeader className="pb-3 flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <XCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
              异常样本诊断
              {errorAnalysis && errorAnalysis.sampled > 0 && (
                <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
                  采样 {errorAnalysis.sampled} 条
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="mt-1">
              自动归类上游错误原因，定位限流、鉴权失败与 5xx 故障渠道
            </CardDescription>
          </div>

          {sortedErrorCategories.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setErrorCategoryFilter('all')}
                className={cn(
                  'px-2 py-1 text-xs rounded-md border transition-colors tabular-nums',
                  errorCategoryFilter === 'all'
                    ? 'bg-foreground text-background border-foreground font-medium'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground'
                )}
              >
                全部 ({errorAnalysis?.sampled || 0})
              </button>
              {sortedErrorCategories.map(([cat, count]) => {
                const meta = CATEGORY_LABELS[cat] || CATEGORY_LABELS.other
                const active = errorCategoryFilter === cat
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() =>
                      setErrorCategoryFilter((prev) => (prev === cat ? 'all' : cat))
                    }
                    className={cn(
                      'px-2 py-1 text-xs rounded-md border transition-colors tabular-nums',
                      active
                        ? 'bg-foreground text-background border-foreground font-medium'
                        : 'bg-card text-muted-foreground border-border hover:text-foreground'
                    )}
                  >
                    {meta.label} · {count}
                  </button>
                )
              })}
            </div>
          )}
        </CardHeader>

        <CardContent className="pt-0">
          {!errorAnalysis || errorAnalysis.sampled === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="窗口期内无错误日志"
              description={`${currentWindowLabel}内所有渠道调用均未捕获到错误样本`}
              className="py-10"
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-4 min-w-0 rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-xs font-medium text-muted-foreground mb-1">
                  错误类别分布
                </div>
                <ThemedEChart
                  buildOption={buildErrorChartOption}
                  height={Math.max(160, sortedErrorCategories.length * 34 + 30)}
                />
              </div>

              <div className="lg:col-span-8 min-w-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[115px]">时间</TableHead>
                      <TableHead className="w-[96px]">类别</TableHead>
                      <TableHead>模型</TableHead>
                      <TableHead className="w-[72px]">渠道</TableHead>
                      <TableHead>用户</TableHead>
                      <TableHead>错误详情</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredErrorSamples.map((s, i) => {
                      const meta = CATEGORY_LABELS[s.category] || CATEGORY_LABELS.other
                      return (
                        <TableRow key={i}>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                            {formatTs(s.created_at)}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={meta.variant}
                              className="text-[10px] px-1.5 py-0"
                            >
                              {meta.label}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className="font-mono text-xs max-w-[140px] truncate"
                            title={s.model_name}
                          >
                            {s.model_name || '-'}
                          </TableCell>
                          <TableCell className="text-xs font-mono text-muted-foreground tabular-nums">
                            #{s.channel_id}
                          </TableCell>
                          <TableCell className="text-xs truncate max-w-[100px]">
                            {s.username || '-'}
                          </TableCell>
                          <TableCell
                            className="text-xs font-mono text-muted-foreground max-w-[300px] truncate"
                            title={s.content}
                          >
                            {s.content}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
