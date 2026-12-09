import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { TrendChart, DailyTrend } from './TrendChart'
import { StatCard } from './StatCard'
import {
  Users,
  Key,
  Server,
  Box,
  Ticket,
  Loader2,
  RefreshCw,
  Activity,
  Database,
  Timer,
  ChevronDown,
  ArrowUpRight,
  User,
  Crown,
  Sparkles,
  Zap,
  Cpu,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Skeleton } from './ui/skeleton'
import { PageHeader, EmptyState } from './ui/page-shell'
import { TabType } from '../lib/navigation'
import { cn } from '../lib/utils'

type RefreshInterval = 0 | 30 | 60 | 120 | 300
type PeriodType = '24h' | '3d' | '7d' | '14d'

interface SystemOverview {
  total_users: number
  active_users: number
  total_tokens: number
  active_tokens: number
  total_channels: number
  active_channels: number
  total_models: number
  total_redemptions: number
  unused_redemptions: number
}

interface UsageStatistics {
  period: string
  total_requests: number
  total_quota_used: number
  total_prompt_tokens: number
  total_completion_tokens: number
  average_response_time: number
  cache_supported?: boolean
  cache_read_tokens?: number
  cache_creation_tokens?: number
  cache_hit_rate?: number
}

interface ModelUsage {
  model_name: string
  request_count: number
  quota_used: number
  prompt_tokens: number
  completion_tokens: number
}

interface TopUserItem {
  user_id: number
  username: string
  request_count: number
  quota_used: number
}

interface NodeHeartbeat {
  node_name: string
  status: 'online' | 'stale'
  is_master: boolean
  version: string
  cpu_percent: number | null
  memory_percent: number | null
  heartbeat_age_sec: number
}

interface SystemInfo {
  scale: string
  is_large_system: boolean
  metrics: {
    total_users: number
    logs_24h: number
    total_logs: number
  }
  tips?: {
    refresh_warning: boolean
    logs_24h_formatted: string
    message: string
  }
}

interface RefreshEstimate {
  show_estimate: boolean
  scale?: string
  estimated_logs?: number
  estimated_logs_formatted?: string
  estimated_seconds?: number
  estimated_time_formatted?: string
  warning?: string
}

interface DashboardProps {
  onNavigate?: (tab: TabType) => void
}

const MODEL_BAR_GRADIENTS = [
  'from-indigo-500 to-blue-500',
  'from-violet-500 to-purple-500',
  'from-sky-500 to-cyan-500',
  'from-emerald-500 to-teal-500',
  'from-amber-500 to-orange-500',
  'from-rose-500 to-pink-500',
  'from-blue-500 to-indigo-400',
  'from-teal-500 to-emerald-400',
]

const AVATAR_GRADIENTS = [
  'from-indigo-500 to-violet-600',
  'from-sky-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-violet-500 to-fuchsia-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
]

export function Dashboard({ onNavigate }: DashboardProps) {
  const { token } = useAuth()
  const { inspectUser } = useInspector()
  const { showToast } = useToast()

  const [overview, setOverview] = useState<SystemOverview | null>(null)
  const [usage, setUsage] = useState<UsageStatistics | null>(null)
  const [models, setModels] = useState<ModelUsage[]>([])
  const [dailyTrends, setDailyTrends] = useState<DailyTrend[]>([])
  const [topUsers, setTopUsers] = useState<TopUserItem[]>([])
  const [topUserSort, setTopUserSort] = useState<'quota' | 'requests'>('quota')
  const [nodesInfo, setNodesInfo] = useState<{
    supported: boolean
    online_nodes: number
    total_nodes: number
    items: NodeHeartbeat[]
  } | null>(null)

  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [period, setPeriod] = useState<PeriodType>('24h')
  const [loadError, setLoadError] = useState<string | null>(null)

  const DASHBOARD_REFRESH_KEY = 'dashboard_refresh_interval'
  const [refreshInterval, setRefreshInterval] = useState<RefreshInterval>(() => {
    const saved = localStorage.getItem(DASHBOARD_REFRESH_KEY)
    return saved ? (parseInt(saved, 10) as RefreshInterval) : 0
  })
  const [countdown, setCountdown] = useState<number>(() => {
    const saved = localStorage.getItem(DASHBOARD_REFRESH_KEY)
    return saved ? parseInt(saved, 10) : 0
  })

  const [lastRefreshTime, setLastRefreshTime] = useState<Date | null>(null)
  const [showIntervalDropdown, setShowIntervalDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const handleRefreshRef = useRef<() => void>(() => {})

  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null)
  const [refreshEstimate, setRefreshEstimate] = useState<RefreshEstimate | null>(null)
  const [showRefreshConfirm, setShowRefreshConfirm] = useState(false)
  const [refreshProgress, setRefreshProgress] = useState<string | null>(null)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const requestTimeoutMs = 30_000
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchOverview = useCallback(
    async (noCache = false, signal?: AbortSignal): Promise<boolean> => {
      try {
        const cacheParam = noCache ? '&no_cache=true' : ''
        const response = await fetch(
          `${apiUrl}/api/dashboard/overview?period=${period}${cacheParam}`,
          { headers: getAuthHeaders(), signal }
        )
        const data = await response.json()
        if (data.success) setOverview(data.data)
        return true
      } catch (error) {
        console.error('Failed to fetch overview:', error)
      }
      return false
    },
    [apiUrl, getAuthHeaders, period]
  )

  const fetchUsage = useCallback(
    async (noCache = false, signal?: AbortSignal): Promise<boolean> => {
      try {
        const cacheParam = noCache ? '&no_cache=true' : ''
        const response = await fetch(
          `${apiUrl}/api/dashboard/usage?period=${period}${cacheParam}`,
          { headers: getAuthHeaders(), signal }
        )
        const data = await response.json()
        if (data.success) setUsage(data.data)
        return true
      } catch (error) {
        console.error('Failed to fetch usage:', error)
      }
      return false
    },
    [apiUrl, getAuthHeaders, period]
  )

  const fetchModels = useCallback(
    async (noCache = false, signal?: AbortSignal): Promise<boolean> => {
      try {
        const cacheParam = noCache ? '&no_cache=true' : ''
        const response = await fetch(
          `${apiUrl}/api/dashboard/models?period=${period}&limit=8${cacheParam}`,
          { headers: getAuthHeaders(), signal }
        )
        const data = await response.json()
        if (data.success) setModels(data.data ?? [])
        return true
      } catch (error) {
        console.error('Failed to fetch models:', error)
      }
      return false
    },
    [apiUrl, getAuthHeaders, period]
  )

  const fetchTrends = useCallback(
    async (noCache = false, signal?: AbortSignal): Promise<boolean> => {
      try {
        const cacheParam = noCache ? '&no_cache=true' : ''
        const url =
          period === '24h'
            ? `${apiUrl}/api/dashboard/trends/hourly?hours=24${cacheParam}`
            : `${apiUrl}/api/dashboard/trends/daily?days=${
                period === '3d' ? 3 : period === '7d' ? 7 : 14
              }${cacheParam}`
        const response = await fetch(url, { headers: getAuthHeaders(), signal })
        const data = await response.json()
        if (data.success) setDailyTrends(data.data ?? [])
        return true
      } catch (error) {
        console.error('Failed to fetch trends:', error)
      }
      return false
    },
    [apiUrl, getAuthHeaders, period]
  )

  const fetchTopUsers = useCallback(
    async (noCache = false, signal?: AbortSignal): Promise<boolean> => {
      try {
        const cacheParam = noCache ? '&no_cache=true' : ''
        const response = await fetch(
          `${apiUrl}/api/dashboard/top-users?period=${period}&limit=10${cacheParam}`,
          { headers: getAuthHeaders(), signal }
        )
        const data = await response.json()
        if (data.success && Array.isArray(data.data)) {
          setTopUsers(data.data)
        } else {
          setTopUsers([])
        }
        return true
      } catch (error) {
        console.error('Failed to fetch top users:', error)
      }
      return false
    },
    [apiUrl, getAuthHeaders, period]
  )

  const fetchAll = useCallback(
    async (noCache = false, signal?: AbortSignal): Promise<boolean> => {
      const results = await Promise.all([
        fetchOverview(noCache, signal),
        fetchUsage(noCache, signal),
        fetchModels(noCache, signal),
        fetchTrends(noCache, signal),
        fetchTopUsers(noCache, signal),
      ])
      return results.every(Boolean)
    },
    [fetchOverview, fetchUsage, fetchModels, fetchTrends, fetchTopUsers]
  )

  const fetchSystemInfo = useCallback(async () => {
    try {
      const [scaleRes, instRes] = await Promise.all([
        fetch(`${apiUrl}/api/dashboard/system-info`, { headers: getAuthHeaders() }).then((r) =>
          r.json()
        ),
        fetch(`${apiUrl}/api/observability/instances`, { headers: getAuthHeaders() })
          .then((r) => r.json())
          .catch(() => null),
      ])
      if (scaleRes?.success) setSystemInfo(scaleRes.data)
      if (instRes?.success) setNodesInfo(instRes.data)
    } catch (error) {
      console.error('Failed to fetch system info:', error)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchRefreshEstimate = useCallback(async () => {
    try {
      const response = await fetch(
        `${apiUrl}/api/dashboard/refresh-estimate?period=${period}`,
        { headers: getAuthHeaders() }
      )
      const data = await response.json()
      if (data.success) setRefreshEstimate(data.data)
    } catch (error) {
      console.error('Failed to fetch refresh estimate:', error)
    }
  }, [apiUrl, getAuthHeaders, period])

  useEffect(() => {
    void fetchSystemInfo()
  }, [fetchSystemInfo])

  useEffect(() => {
    const controller = new AbortController()
    let mounted = true

    const loadData = async () => {
      setLoadError(null)
      setLoading(true)

      const timeoutId = window.setTimeout(() => {
        if (mounted) setLoadError('仪表盘加载超时，请稍后重试（可能是数据库负载过高）')
        controller.abort()
      }, requestTimeoutMs)

      try {
        await fetchAll(false, controller.signal)
      } finally {
        window.clearTimeout(timeoutId)
        if (mounted) setLoading(false)
      }
    }
    void loadData()

    return () => {
      mounted = false
      controller.abort()
    }
  }, [fetchAll, requestTimeoutMs])

  const handleRetry = async () => {
    setRefreshing(true)
    setLoadError(null)

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), requestTimeoutMs)

    try {
      const ok = await fetchAll(false, controller.signal)
      if (!ok || controller.signal.aborted) {
        showToast('error', '重试失败，请稍后再试')
        setLoadError('重试失败，请稍后再试（可能是数据库负载过高）')
      }
    } finally {
      window.clearTimeout(timeoutId)
      setRefreshing(false)
      controller.abort()
    }
  }

  const handleRefresh = async () => {
    if (systemInfo?.is_large_system && !showRefreshConfirm) {
      await fetchRefreshEstimate()
      setShowRefreshConfirm(true)
      return
    }

    setShowRefreshConfirm(false)
    setRefreshing(true)
    setLoadError(null)

    if (systemInfo?.is_large_system) {
      setRefreshProgress('正在强制刷新缓存...')
    }

    const controller = new AbortController()
    const timeout = systemInfo?.is_large_system ? 60_000 : requestTimeoutMs
    const timeoutId = window.setTimeout(() => controller.abort(), timeout)

    try {
      const ok = await fetchAll(true, controller.signal)
      if (ok && !controller.signal.aborted) {
        showToast('success', '仪表盘数据已刷新')
        setLastRefreshTime(new Date())
        if (refreshInterval > 0) setCountdown(refreshInterval)
      } else {
        showToast('error', '刷新失败，请稍后再试')
        setLoadError('刷新失败，请稍后再试（可能是数据库负载过高）')
      }
    } finally {
      window.clearTimeout(timeoutId)
      setRefreshing(false)
      setRefreshProgress(null)
      controller.abort()
    }
  }

  useEffect(() => {
    handleRefreshRef.current = handleRefresh
  })

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowIntervalDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    if (refreshInterval === 0) {
      setCountdown(0)
      return
    }

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          handleRefreshRef.current()
          return refreshInterval
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [refreshInterval])

  const handleSetRefreshInterval = (interval: RefreshInterval) => {
    setRefreshInterval(interval)
    if (interval > 0) {
      setCountdown(interval)
      localStorage.setItem(DASHBOARD_REFRESH_KEY, interval.toString())
      showToast('success', `自动刷新已设为 ${getIntervalLabel(interval)}`)
    } else {
      localStorage.removeItem(DASHBOARD_REFRESH_KEY)
      showToast('info', '自动刷新已关闭')
    }
    setShowIntervalDropdown(false)
  }

  const formatCountdown = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`
  }

  const getIntervalLabel = (interval: RefreshInterval) => {
    switch (interval) {
      case 30:
        return '30 秒'
      case 60:
        return '1 分钟'
      case 120:
        return '2 分钟'
      case 300:
        return '5 分钟'
      default:
        return '关闭'
    }
  }

  const formatQuota = (quota: number) => `$${((quota || 0) / 500000).toFixed(2)}`
  const formatCompactTokens = (n: number) => {
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`
    if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`
    return n.toLocaleString('zh-CN')
  }
  const getPeriodLabel = () =>
    period === '24h' ? '24小时' : period === '3d' ? '3天' : period === '7d' ? '7天' : '14天'

  const sortedTopUsers = useMemo(() => {
    const copy = [...topUsers]
    copy.sort((a, b) =>
      topUserSort === 'quota'
        ? (b.quota_used || 0) - (a.quota_used || 0)
        : (b.request_count || 0) - (a.request_count || 0)
    )
    return copy.slice(0, 8)
  }, [topUsers, topUserSort])

  const totalPromptTokens = Number(usage?.total_prompt_tokens || 0)
  const totalCompletionTokens = Number(usage?.total_completion_tokens || 0)
  const totalTokens = totalPromptTokens + totalCompletionTokens
  const totalModelRequests = useMemo(
    () => models.reduce((acc, m) => acc + Number(m.request_count || 0), 0),
    [models]
  )
  const maxModelRequests = useMemo(
    () => Math.max(...models.map((m) => Number(m.request_count || 0)), 1),
    [models]
  )

  if (loadError && !overview) {
    return (
      <div className="py-24">
        <EmptyState
          icon={Activity}
          title="仪表盘加载异常"
          description={loadError}
          action={
            <Button variant="outline" size="sm" onClick={handleRetry} disabled={refreshing}>
              <RefreshCw className={cn('h-3.5 w-3.5 mr-1.5', refreshing && 'animate-spin')} />
              {refreshing ? '重试中...' : '重新加载'}
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Large-system refresh confirmation modal */}
      {showRefreshConfirm && refreshEstimate?.show_estimate && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center z-50">
          <div className="elevated-card border border-border rounded-2xl p-6 max-w-md w-full mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-10 w-10 rounded-xl border border-amber-500/25 bg-amber-500/15 flex items-center justify-center">
                <Database className="h-5 w-5 text-amber-600 dark:text-amber-300" />
              </div>
              <div>
                <h3 className="text-sm font-semibold">确认穿透缓存刷新</h3>
                <p className="text-xs text-muted-foreground">
                  {refreshEstimate.scale === 'large' ? '大型数据规模' : '超大型数据规模'}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 mb-5">
              <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">预计扫描日志</span>
                  <span className="font-semibold tabular-nums">
                    {refreshEstimate.estimated_logs_formatted} 条
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">预计查询耗时</span>
                  <span className="font-semibold tabular-nums">
                    {refreshEstimate.estimated_time_formatted}
                  </span>
                </div>
              </div>
              {refreshEstimate.warning && (
                <p className="text-xs text-amber-600 dark:text-amber-300">
                  {refreshEstimate.warning}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowRefreshConfirm(false)
                  setRefreshEstimate(null)
                }}
              >
                取消
              </Button>
              <Button size="sm" onClick={handleRefresh}>
                确认刷新
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Large-system refresh progress overlay */}
      {refreshing && refreshProgress && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-[2px] flex items-center justify-center z-50">
          <div className="elevated-card border border-border rounded-2xl p-6 max-w-xs w-full mx-4 text-center space-y-3">
            <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto" />
            <div>
              <p className="text-sm font-semibold">{refreshProgress}</p>
              <p className="text-xs text-muted-foreground mt-1">
                正在聚合 {refreshEstimate?.estimated_logs_formatted || '全量'} 条日志数据...
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ── Page Header ── */}
      <PageHeader
        title="全景态势概览"
        description="实时追踪网关节点健康、模型调用吞吐、Prompt 缓存效率与头部用户消耗"
        badge={
          systemInfo?.is_large_system ? (
            <Badge variant="default" className="text-[11px]">
              24h 日志 {systemInfo.tips?.logs_24h_formatted || systemInfo.metrics.logs_24h.toLocaleString()}
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {/* Period Segmented Switch */}
            <div className="inline-flex items-center rounded-xl border border-border/85 bg-muted/65 p-0.5 h-[34px]">
              {(['24h', '3d', '7d', '14d'] as PeriodType[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setDailyTrends([])
                    setPeriod(p)
                  }}
                  className={cn(
                    'px-3 h-7 text-xs font-medium rounded-lg transition-all',
                    period === p
                      ? 'bg-card text-primary dark:text-indigo-300 font-semibold shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {p === '24h' ? '24小时' : p === '3d' ? '3天' : p === '7d' ? '7天' : '14天'}
                </button>
              ))}
            </div>

            {/* Auto-Refresh Selector */}
            <div className="relative" ref={dropdownRef}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowIntervalDropdown((v) => !v)}
                className="h-[34px] gap-1.5 text-xs"
              >
                <Timer className="h-3.5 w-3.5 text-primary" />
                {refreshInterval > 0 ? (
                  <span className="font-mono tabular-nums text-primary font-semibold">
                    {formatCountdown(countdown)}
                  </span>
                ) : (
                  <span className="text-muted-foreground">自动刷新</span>
                )}
                <ChevronDown className="h-3 w-3 text-muted-foreground" />
              </Button>

              {showIntervalDropdown && (
                <div className="elevated-card absolute right-0 mt-1.5 w-44 rounded-xl border border-border z-40 py-1">
                  <div className="px-3 py-1.5 text-[11px] font-medium text-muted-foreground border-b border-border">
                    定时刷新频率
                  </div>
                  {([0, 30, 60, 120, 300] as RefreshInterval[]).map((interval) => (
                    <button
                      key={interval}
                      type="button"
                      onClick={() => handleSetRefreshInterval(interval)}
                      className={cn(
                        'w-full text-left px-3 py-1.5 text-xs hover:bg-accent transition-colors flex items-center justify-between',
                        refreshInterval === interval &&
                          'font-semibold text-primary bg-primary/[0.08]'
                      )}
                    >
                      <span>{getIntervalLabel(interval)}</span>
                      {refreshInterval === interval && (
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                      )}
                    </button>
                  ))}
                  {lastRefreshTime && (
                    <div className="px-3 py-1.5 border-t border-border text-[10px] text-muted-foreground tabular-nums">
                      上次刷新{' '}
                      {lastRefreshTime.toLocaleTimeString('zh-CN', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Manual Refresh */}
            <Button
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
              className="h-[34px] gap-1.5 text-xs"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              刷新数据
            </Button>
          </div>
        }
      />

      {/* ── Row 1: 5 Jewel-Toned Bento Resource Cards ── */}
      {loading && !overview ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <StatCard
            title="注册用户"
            value={overview?.total_users || 0}
            subValue={`${(overview?.active_users || 0).toLocaleString('zh-CN')} 活跃 (${getPeriodLabel()})`}
            icon={Users}
            color="indigo"
            onClick={onNavigate ? () => onNavigate('users') : undefined}
          />
          <StatCard
            title="API 令牌"
            value={overview?.total_tokens || 0}
            subValue={`${(overview?.active_tokens || 0).toLocaleString('zh-CN')} 活跃调用`}
            icon={Key}
            color="violet"
            onClick={onNavigate ? () => onNavigate('tokens') : undefined}
          />
          <StatCard
            title="上游渠道"
            value={overview?.total_channels || 0}
            subValue={`${overview?.active_channels || 0} 在线 · ${Math.max(0, (overview?.total_channels || 0) - (overview?.active_channels || 0))} 停用`}
            icon={Server}
            color={
              overview && overview.total_channels > 0 && overview.active_channels === 0
                ? 'rose'
                : 'emerald'
            }
            onClick={onNavigate ? () => onNavigate('channels') : undefined}
          />
          <StatCard
            title="接入模型"
            value={overview?.total_models || 0}
            subValue="已激活路由能力"
            icon={Box}
            color="sky"
            onClick={onNavigate ? () => onNavigate('model-status') : undefined}
          />
          <StatCard
            title="兑换码库存"
            value={overview?.total_redemptions || 0}
            subValue={`${(overview?.unused_redemptions || 0).toLocaleString('zh-CN')} 张待核销`}
            icon={Ticket}
            color="amber"
            onClick={onNavigate ? () => onNavigate('redemptions') : undefined}
          />
        </div>
      )}

      {/* ── Row 2: Aurora Live Cluster & Traffic Telemetry Banner ── */}
      {loading && !usage ? (
        <Skeleton className="h-28 w-full rounded-2xl" />
      ) : (
        <div className="elevated-card relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-indigo-500/[0.06] via-card to-sky-500/[0.06] dark:from-indigo-500/[0.12] dark:via-card dark:to-sky-500/[0.08]">
          <div className="pointer-events-none absolute -left-16 -top-16 h-40 w-40 rounded-full bg-indigo-500/15 blur-3xl" />
          <div className="pointer-events-none absolute -right-16 -bottom-16 h-40 w-40 rounded-full bg-emerald-500/15 blur-3xl" />

          {/* Top Cluster Heartbeat Strip */}
          {nodesInfo?.supported && nodesInfo.items.length > 0 && (
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/70 px-4 sm:px-5 py-2.5 text-xs bg-background/35">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  集群实例 ({nodesInfo.online_nodes}/{nodesInfo.total_nodes} 在线)
                </span>

                <div className="flex items-center gap-2 flex-wrap">
                  {nodesInfo.items.slice(0, 4).map((n) => (
                    <span
                      key={n.node_name}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-card/85 px-2.5 py-0.5 font-mono text-[11px] shadow-sm"
                    >
                      <Cpu className="h-3 w-3 text-indigo-500" />
                      <span className="font-semibold text-foreground">{n.node_name}</span>
                      {n.is_master && (
                        <span className="rounded bg-primary/15 px-1 py-0 text-[9px] font-bold text-primary dark:text-indigo-300">
                          MASTER
                        </span>
                      )}
                      {n.version && <span className="text-muted-foreground">{n.version}</span>}
                      {n.cpu_percent !== null && (
                        <span className="text-sky-600 dark:text-sky-300 tabular-nums">
                          CPU {n.cpu_percent}%
                        </span>
                      )}
                      {n.memory_percent !== null && (
                        <span className="text-violet-600 dark:text-violet-300 tabular-nums">
                          MEM {n.memory_percent}%
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('perf-observability')}
                  className="inline-flex items-center gap-1 font-medium text-primary dark:text-indigo-300 hover:underline shrink-0 self-end sm:self-auto"
                >
                  性能与节点详情
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Traffic & Prompt Cache Metrics Matrix */}
          <div
            className={cn(
              'relative z-10 grid grid-cols-2 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border/70',
              usage?.cache_supported ? 'lg:grid-cols-7' : 'lg:grid-cols-6'
            )}
          >
            {[
              {
                label: `请求吞吐 (${getPeriodLabel()})`,
                value: (usage?.total_requests || 0).toLocaleString('zh-CN'),
                raw: usage?.total_requests,
                dot: 'bg-indigo-500',
                tone: 'text-foreground',
              },
              {
                label: '消耗总额度',
                value: formatQuota(usage?.total_quota_used || 0),
                dot: 'bg-emerald-500',
                tone: 'text-emerald-600 dark:text-emerald-300',
              },
              {
                label: '总吞吐 Token',
                value: formatCompactTokens(totalTokens),
                raw: totalTokens,
                dot: 'bg-violet-500',
                tone: 'text-foreground',
              },
              {
                label: '输入 Prompt',
                value: formatCompactTokens(totalPromptTokens),
                raw: totalPromptTokens,
                dot: 'bg-sky-500',
                tone: 'text-foreground',
              },
              {
                label: '输出 Completion',
                value: formatCompactTokens(totalCompletionTokens),
                raw: totalCompletionTokens,
                dot: 'bg-teal-500',
                tone: 'text-foreground',
              },
              ...(usage?.cache_supported
                ? [
                    {
                      label: `Prompt 缓存命中 (${usage.cache_hit_rate ?? 0}%)`,
                      value: formatCompactTokens(Number(usage.cache_read_tokens || 0)),
                      raw: Number(usage.cache_read_tokens || 0),
                      dot: 'bg-amber-500',
                      tone: 'text-amber-600 dark:text-amber-300',
                    },
                  ]
                : []),
              {
                label: '平均响应耗时',
                value: `${(usage?.average_response_time || 0).toFixed(1)} s`,
                dot: 'bg-rose-500',
                tone: 'text-foreground',
              },
            ].map((cell) => (
              <div key={cell.label} className="px-4 py-4">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground truncate">
                  <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', cell.dot)} />
                  <span className="truncate">{cell.label}</span>
                </div>
                <div
                  className={cn(
                    'mt-1.5 text-xl font-bold tracking-tight tabular-nums truncate',
                    cell.tone
                  )}
                  title={cell.raw !== undefined ? cell.raw.toLocaleString('zh-CN') : cell.value}
                >
                  {cell.value}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Row 3: Dual-Axis ECharts Trend + Multi-Gradient Top Models Breakdown ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 xl:col-span-8">
          <TrendChart
            data={dailyTrends}
            period={period}
            loading={loading}
            totalRequests={Number(usage?.total_requests || 0)}
          />
        </div>

        <Card className="lg:col-span-5 xl:col-span-4 flex flex-col relative overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-violet-500/75 via-fuchsia-500/50 to-sky-500/70" />
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-violet-500/20 bg-violet-500/10 text-violet-600 dark:text-violet-300">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-sm font-semibold">热门模型热度榜</CardTitle>
                <CardDescription className="mt-0.5">
                  {getPeriodLabel()}内调用量 Top {Math.max(models.length, 8)}
                </CardDescription>
              </div>
            </div>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary dark:text-indigo-300 hover:underline"
              >
                全部分析
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
          </CardHeader>

          <CardContent className="flex-1 pt-0">
            {loading && models.length === 0 ? (
              <div className="space-y-3 py-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-8 w-full rounded-lg" />
                ))}
              </div>
            ) : models.length === 0 ? (
              <EmptyState
                icon={Box}
                title="暂无模型调用记录"
                description="当前时间窗口内没有模型消耗数据"
                className="h-[260px] border-none bg-muted/20"
              />
            ) : (
              <div className="space-y-3 py-1">
                {models.map((m, idx) => {
                  const reqs = Number(m.request_count || 0)
                  const barWidth = (reqs / maxModelRequests) * 100
                  const share =
                    totalModelRequests > 0 ? ((reqs / totalModelRequests) * 100).toFixed(1) : '0.0'
                  const grad = MODEL_BAR_GRADIENTS[idx % MODEL_BAR_GRADIENTS.length]

                  return (
                    <div key={m.model_name} className="space-y-1.5 group">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[10px] font-bold text-muted-foreground/80 w-4 shrink-0 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span
                            className="font-mono font-semibold text-foreground truncate group-hover:text-primary transition-colors"
                            title={m.model_name}
                          >
                            {m.model_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="rounded-md bg-emerald-500/10 border border-emerald-500/15 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            {formatQuota(Number(m.quota_used || 0))}
                          </span>
                          <span className="font-semibold text-foreground w-12 text-right">
                            {reqs.toLocaleString('zh-CN')}
                          </span>
                          <span className="text-[11px] text-muted-foreground w-10 text-right">
                            {share}%
                          </span>
                        </div>
                      </div>
                      <div className="h-2 w-full rounded-full bg-muted/80 overflow-hidden p-[1px]">
                        <div
                          className={cn(
                            'h-full rounded-full bg-gradient-to-r transition-all duration-500',
                            grad
                          )}
                          style={{ width: `${Math.max(barWidth, 3)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Row 4: Top Active Users Bento Leaderboard with Gradient Avatars & Medals ── */}
      <Card className="relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-amber-500/75 via-indigo-500/60 to-emerald-500/70" />
        <CardHeader className="pb-3.5 flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-amber-500/25 bg-amber-500/15 text-amber-600 dark:text-amber-300">
              <Crown className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-sm font-semibold">头部活跃用户榜</CardTitle>
              <CardDescription className="mt-0.5">
                {getPeriodLabel()}内消耗与请求最密集账号，点击卡片一键在右侧滑出风控与设备画像
              </CardDescription>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-border/85 bg-muted/65 p-0.5 h-8">
              <button
                type="button"
                onClick={() => setTopUserSort('quota')}
                className={cn(
                  'px-3 h-[26px] py-1 text-xs font-medium rounded-lg transition-all',
                  topUserSort === 'quota'
                    ? 'bg-card text-primary dark:text-indigo-300 font-semibold shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                按消耗额度
              </button>
              <button
                type="button"
                onClick={() => setTopUserSort('requests')}
                className={cn(
                  'px-3 h-[26px] py-1 text-xs font-medium rounded-lg transition-all',
                  topUserSort === 'requests'
                    ? 'bg-card text-primary dark:text-indigo-300 font-semibold shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                按请求次数
              </button>
            </div>

            {onNavigate && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => onNavigate('risk')}
              >
                <Zap className="h-3.5 w-3.5 mr-1 text-amber-500" />
                风控排行
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          {loading && sortedTopUsers.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-20 rounded-xl" />
              ))}
            </div>
          ) : sortedTopUsers.length === 0 ? (
            <EmptyState
              icon={User}
              title="暂无活跃用户消耗记录"
              description="当前周期内尚无用户调用产生额度或请求统计"
              className="py-8 border-none bg-muted/20"
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {sortedTopUsers.map((u, idx) => {
                const initial = (u.username || 'U').charAt(0).toUpperCase()
                const avatarGrad = AVATAR_GRADIENTS[u.user_id % AVATAR_GRADIENTS.length]
                const medalBadge =
                  idx === 0
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                    : idx === 1
                      ? 'bg-slate-400/15 text-slate-600 dark:text-slate-300 border-slate-400/30'
                      : idx === 2
                        ? 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30'
                        : 'bg-muted text-muted-foreground border-border'

                return (
                  <button
                    key={u.user_id}
                    type="button"
                    onClick={() => inspectUser(u.user_id, u.username)}
                    className="group relative flex items-center justify-between gap-3 rounded-xl border border-border/85 bg-background/60 hover:bg-card hover:border-primary/40 hover:-translate-y-[2px] hover:shadow-md px-3.5 py-3 text-left transition-all duration-200"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <div
                          className={cn(
                            'flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br text-white text-sm font-bold shadow-sm',
                            avatarGrad
                          )}
                        >
                          {initial}
                        </div>
                        <span
                          className={cn(
                            'absolute -top-1.5 -left-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full border px-1 font-mono text-[10px] font-bold tabular-nums backdrop-blur-md',
                            medalBadge
                          )}
                        >
                          {idx + 1}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-foreground truncate group-hover:text-primary transition-colors">
                          {u.username || `用户 #${u.user_id}`}
                        </div>
                        <div className="text-[11px] font-mono text-muted-foreground mt-0.5 tabular-nums">
                          #{u.user_id} · {(u.request_count || 0).toLocaleString('zh-CN')} 次请求
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-300">
                        {formatQuota(u.quota_used || 0)}
                      </div>
                      <div className="text-[10px] font-medium text-muted-foreground group-hover:text-primary transition-colors mt-0.5">
                        画像 →
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
