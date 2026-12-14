import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { cn, escapeHtml } from '../lib/utils'
import {
  RefreshCw,
  Trash2,
  AlertTriangle,
  Loader2,
  Timer,
  ChevronDown,
  Search,
  BarChart3,
  Users,
  Box,
  X,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Progress } from './ui/progress'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { ModelName, getModelIconUrl } from './modelIcons'

interface UserRanking {
  user_id: number
  username: string
  request_count: number
  quota_used: number
}

interface ModelStats {
  model_name: string
  total_requests: number
  success_count: number
  failure_count: number
  empty_count: number
  success_rate: number
  empty_rate: number
}

interface AnalyticsState {
  last_log_id: number
  last_processed_at: number
  total_processed: number
}

interface SyncStatus {
  last_log_id: number
  max_log_id: number
  init_cutoff_id: number | null
  total_logs_in_db: number
  total_processed: number
  progress_percent: number
  remaining_logs: number
  is_synced: boolean
  is_initializing: boolean
  needs_initial_sync: boolean
  data_inconsistent: boolean
  needs_reset: boolean
}

type ModelSortKey = 'requests_desc' | 'failures_desc' | 'success_asc' | 'empty_desc'

function formatCountdown(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`
}

const getIntervalLabel = (interval: number) => {
  switch (interval) {
    case 0:
      return '关闭'
    case 10:
      return '10 秒'
    case 30:
      return '30 秒'
    case 60:
      return '1 分钟'
    case 120:
      return '2 分钟'
    case 300:
      return '5 分钟'
    case 600:
      return '10 分钟'
    default:
      return '关闭'
  }
}

export function Analytics() {
  const { token } = useAuth()
  const { inspectUser } = useInspector()
  const { showToast } = useToast()

  // Auto refresh interval in seconds - updated based on system scale if not manually configured
  const DEFAULT_REFRESH_INTERVAL = 60
  const REFRESH_INTERVAL_KEY = 'analytics_refresh_interval'
  const COUNTDOWN_STORAGE_KEY = 'analytics_countdown'
  const LAST_VISIT_KEY = 'analytics_last_visit'

  const [refreshInterval, setRefreshInterval] = useState(() => {
    const saved = localStorage.getItem(REFRESH_INTERVAL_KEY)
    return saved ? parseInt(saved, 10) : DEFAULT_REFRESH_INTERVAL
  })
  const refreshIntervalRef = useRef(refreshInterval)

  const [showIntervalDropdown, setShowIntervalDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowIntervalDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const [state, setState] = useState<AnalyticsState | null>(null)
  const [syncStatus, setSyncStatus] = useState<SyncStatus | null>(null)
  const [displayProgress, setDisplayProgress] = useState(0)
  const [requestRanking, setRequestRanking] = useState<UserRanking[]>([])
  const [quotaRanking, setQuotaRanking] = useState<UserRanking[]>([])
  const [modelStats, setModelStats] = useState<ModelStats[]>([])
  const [loading, setLoading] = useState(true)
  const [processing, setProcessing] = useState(false)
  const [batchProcessing, setBatchProcessing] = useState(false)
  const [isPageRefresh, setIsPageRefresh] = useState(false)
  const batchAbortRef = useRef(false)
  const batchStartTimeRef = useRef(0)
  const batchTotalProcessedRef = useRef(0)

  // Local filter & sort controls for Model Statistics
  const [modelSearch, setModelSearch] = useState('')
  const [modelSort, setModelSort] = useState<ModelSortKey>('requests_desc')

  const [countdown, setCountdown] = useState(() => {
    const saved = sessionStorage.getItem(COUNTDOWN_STORAGE_KEY)
    return saved ? parseInt(saved, 10) : DEFAULT_REFRESH_INTERVAL
  })
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const apiUrl = import.meta.env.VITE_API_URL || ''

  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  useEffect(() => {
    const fetchSystemScale = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/system/scale`, { headers: getAuthHeaders() })
        const res = await response.json()
        if (res.success && res.data?.settings) {
          const interval = res.data.settings.frontend_refresh_interval || DEFAULT_REFRESH_INTERVAL
          const saved = localStorage.getItem(REFRESH_INTERVAL_KEY)
          if (!saved) {
            setRefreshInterval(interval)
            refreshIntervalRef.current = interval
            setCountdown(interval)
          }
        }
      } catch (e) {
        console.error('Failed to fetch system scale:', e)
      }
    }
    fetchSystemScale()
  }, [apiUrl, getAuthHeaders])

  useEffect(() => {
    refreshIntervalRef.current = refreshInterval
  }, [refreshInterval])

  const handleRefreshIntervalChange = useCallback(
    (val: number) => {
      setRefreshInterval(val)
      setCountdown(val)
      refreshIntervalRef.current = val
      if (val > 0) {
        localStorage.setItem(REFRESH_INTERVAL_KEY, val.toString())
        const label = val >= 60 ? `${val / 60}分钟` : `${val}秒`
        showToast('success', `日志分析自动刷新已设置为 ${label}`)
      } else {
        localStorage.removeItem(REFRESH_INTERVAL_KEY)
        showToast('info', '日志分析自动刷新已关闭')
      }
    },
    [showToast]
  )

  useEffect(() => {
    const lastVisit = sessionStorage.getItem(LAST_VISIT_KEY)
    const now = Date.now()

    if (!lastVisit || now - parseInt(lastVisit, 10) > 2000) {
      setIsPageRefresh(true)
      setCountdown(refreshIntervalRef.current)
      sessionStorage.removeItem(COUNTDOWN_STORAGE_KEY)
    }

    sessionStorage.setItem(LAST_VISIT_KEY, now.toString())

    return () => {
      sessionStorage.setItem(LAST_VISIT_KEY, Date.now().toString())
    }
  }, [])

  useEffect(() => {
    if (countdown > 0) {
      sessionStorage.setItem(COUNTDOWN_STORAGE_KEY, countdown.toString())
    }
  }, [countdown])

  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean
    title: string
    message: string
    type: 'warning' | 'danger' | 'info'
    onConfirm: () => void
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'warning',
    onConfirm: () => {},
  })

  // Smooth progress animation while batch processing
  useEffect(() => {
    if (!batchProcessing) {
      setDisplayProgress(syncStatus?.progress_percent || 0)
      return
    }

    const targetProgress = syncStatus?.progress_percent || 0

    const interval = setInterval(() => {
      setDisplayProgress((prev) => {
        if (prev >= targetProgress) {
          if (prev < targetProgress + 2 && prev < 99) {
            return prev + 0.02
          }
          return Math.min(prev, 99.9)
        }
        const diff = targetProgress - prev
        const increment = Math.max(0.05, diff * 0.15)
        return Math.min(prev + increment, targetProgress)
      })
    }, 100)

    return () => clearInterval(interval)
  }, [syncStatus?.progress_percent, batchProcessing])

  const fetchSyncStatus = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/analytics/sync-status`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) setSyncStatus(data.data)
    } catch (error) {
      console.error('Failed to fetch sync status:', error)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchAnalytics = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/analytics/summary`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setState(data.data.state)
        setRequestRanking(data.data.user_request_ranking || [])
        setQuotaRanking(data.data.user_quota_ranking || [])
        setModelStats(data.data.model_statistics || [])
      }
    } catch (error) {
      console.error('Failed to fetch analytics:', error)
      showToast('error', '加载分析数据失败')
    } finally {
      setLoading(false)
    }
  }, [apiUrl, getAuthHeaders, showToast])

  const resetCountdown = useCallback(() => {
    setCountdown(refreshIntervalRef.current)
  }, [])

  const syncStatusRef = useRef(syncStatus)
  useEffect(() => {
    syncStatusRef.current = syncStatus
  }, [syncStatus])

  useEffect(() => {
    if (loading || !syncStatus) return
    if (!isPageRefresh) return
    if (syncStatus.needs_initial_sync || syncStatus.is_initializing) {
      setIsPageRefresh(false)
      return
    }

    const autoProcess = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/analytics/process`, {
          method: 'POST',
          headers: getAuthHeaders(),
        })
        const data = await response.json()
        if (data.success) {
          fetchAnalytics()
          fetchSyncStatus()
        }
      } catch (error) {
        console.error('Auto process on refresh failed:', error)
      }
    }

    if (syncStatus.is_synced) {
      autoProcess()
    }
    setIsPageRefresh(false)
  }, [isPageRefresh, loading, syncStatus, apiUrl, getAuthHeaders, fetchAnalytics, fetchSyncStatus])

  useEffect(() => {
    if (batchProcessing || loading) return
    if (!syncStatus) return
    if (syncStatus.needs_initial_sync || syncStatus.is_initializing) {
      setCountdown(0)
      return
    }
    if (refreshInterval <= 0) {
      setCountdown(0)
      return
    }

    const doAutoRefresh = async () => {
      const currentStatus = syncStatusRef.current
      if (currentStatus?.is_synced) {
        try {
          const response = await fetch(`${apiUrl}/api/analytics/process`, {
            method: 'POST',
            headers: getAuthHeaders(),
          })
          const data = await response.json()
          if (data.success) {
            fetchAnalytics()
            fetchSyncStatus()
          }
        } catch (error) {
          console.error('Auto process failed:', error)
        }
      } else {
        fetchAnalytics()
        fetchSyncStatus()
      }
    }

    countdownRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          doAutoRefresh()
          return refreshIntervalRef.current
        }
        return prev - 1
      })
    }, 1000)

    return () => {
      if (countdownRef.current) {
        clearInterval(countdownRef.current)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    batchProcessing,
    loading,
    syncStatus?.needs_initial_sync,
    syncStatus?.is_initializing,
    apiUrl,
    refreshInterval,
  ])

  const processLogs = async () => {
    setProcessing(true)
    resetCountdown()
    try {
      const response = await fetch(`${apiUrl}/api/analytics/process`, {
        method: 'POST',
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        if (data.processed > 0) {
          showToast('success', `已处理 ${data.processed} 条日志`)
        } else {
          showToast('info', '没有新日志需要处理')
        }
        fetchAnalytics()
        fetchSyncStatus()
      } else {
        showToast('error', data.message || '处理失败')
      }
    } catch (error) {
      console.error('Failed to process logs:', error)
      showToast('error', '处理日志失败')
    } finally {
      setProcessing(false)
    }
  }

  const batchProcessLogs = async (isAutoSync = false) => {
    if (!isAutoSync) {
      setConfirmDialog({
        isOpen: true,
        title: '批量同步历史日志',
        message: '确定要进行批量同步吗？这将扫描并聚合历史日志记录，可能需要数分钟时间。',
        type: 'info',
        onConfirm: () => {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
          startBatchProcess()
        },
      })
      return
    }
    await startBatchProcess()
  }

  const startBatchProcess = async () => {
    setBatchProcessing(true)
    batchAbortRef.current = false
    batchStartTimeRef.current = Date.now()
    batchTotalProcessedRef.current = 0
    let consecutiveFailures = 0
    const MAX_CONSECUTIVE_FAILURES = 3
    const MAX_TOTAL_TIMEOUT_MS = 10 * 60 * 1000

    const processLoop = async () => {
      while (!batchAbortRef.current) {
        const elapsed = Date.now() - batchStartTimeRef.current
        if (elapsed >= MAX_TOTAL_TIMEOUT_MS) {
          showToast(
            'info',
            `批处理已运行 ${Math.floor(elapsed / 60000)} 分钟，自动暂停。可再次点击继续同步。`
          )
          break
        }

        try {
          const response = await fetch(`${apiUrl}/api/analytics/batch?max_iterations=100`, {
            method: 'POST',
            headers: getAuthHeaders(),
          })
          const data = await response.json()

          if (data.success) {
            consecutiveFailures = 0
            batchTotalProcessedRef.current += data.total_processed || 0
            await fetchSyncStatus()

            if (data.completed) {
              showToast(
                'success',
                `同步完成！共处理 ${batchTotalProcessedRef.current.toLocaleString('zh-CN')} 条日志`
              )
              await fetchAnalytics()
              break
            }
            await new Promise((resolve) => setTimeout(resolve, 100))
          } else {
            consecutiveFailures++
            console.error('Batch process failed:', data.message)
            if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
              showToast(
                'error',
                `连续 ${MAX_CONSECUTIVE_FAILURES} 次批处理失败，已停止。请检查后端日志。`
              )
              break
            }
            await new Promise((resolve) => setTimeout(resolve, 2000))
          }
        } catch (error) {
          consecutiveFailures++
          console.error('Batch process error:', error)
          if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
            showToast('error', `连续 ${MAX_CONSECUTIVE_FAILURES} 次网络错误，已停止。`)
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 3000))
        }
      }

      if (batchAbortRef.current) {
        showToast('info', '批处理已手动停止')
        await fetchSyncStatus()
        await fetchAnalytics()
      }
      setBatchProcessing(false)
    }

    processLoop()
  }

  const stopBatchProcess = () => {
    batchAbortRef.current = true
  }

  const resetAnalytics = async () => {
    setConfirmDialog({
      isOpen: true,
      title: '重置分析数据',
      message: '确定要重置所有分析缓存数据吗？此操作不可恢复，后续需重新扫描同步日志。',
      type: 'danger',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
        try {
          const response = await fetch(`${apiUrl}/api/analytics/reset`, {
            method: 'POST',
            headers: getAuthHeaders(),
          })
          const data = await response.json()
          if (data.success) {
            showToast('success', '分析数据已重置')
            fetchAnalytics()
            fetchSyncStatus()
          } else {
            showToast('error', '重置失败')
          }
        } catch (error) {
          console.error('Failed to reset analytics:', error)
          showToast('error', '重置失败')
        }
      },
    })
  }

  const autoResetInconsistent = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/analytics/check-consistency?auto_reset=true`, {
        method: 'POST',
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success && data.reset) {
        showToast('success', '检测到日志游标异常，分析数据已自动重置')
        fetchAnalytics()
        fetchSyncStatus()
      }
    } catch (error) {
      console.error('Failed to auto reset:', error)
      showToast('error', '自动重置失败')
    }
  }

  useEffect(() => {
    fetchAnalytics()
    fetchSyncStatus()
  }, [fetchAnalytics, fetchSyncStatus])

  const formatQuota = (quota: number) => `$${((quota || 0) / 500000).toFixed(2)}`
  const formatNumber = (num: number) => (num || 0).toLocaleString('zh-CN')
  const formatTimestamp = (ts: number) =>
    ts
      ? new Date(ts * 1000).toLocaleString('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : '从未'

  const maxRequestCount = useMemo(
    () => Math.max(...requestRanking.map((u) => Number(u.request_count || 0)), 1),
    [requestRanking]
  )

  const maxQuotaUsed = useMemo(
    () => Math.max(...quotaRanking.map((u) => Number(u.quota_used || 0)), 1),
    [quotaRanking]
  )

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase()
    const list = q
      ? modelStats.filter((m) => m.model_name.toLowerCase().includes(q))
      : [...modelStats]

    list.sort((a, b) => {
      switch (modelSort) {
        case 'failures_desc':
          return b.failure_count - a.failure_count || b.total_requests - a.total_requests
        case 'success_asc':
          return a.success_rate - b.success_rate || b.total_requests - a.total_requests
        case 'empty_desc':
          return b.empty_rate - a.empty_rate || b.total_requests - a.total_requests
        case 'requests_desc':
        default:
          return b.total_requests - a.total_requests
      }
    })
    return list
  }, [modelStats, modelSearch, modelSort])

  const topChartModels = useMemo(() => {
    return [...modelStats]
      .sort((a, b) => b.total_requests - a.total_requests)
      .slice(0, 12)
  }, [modelStats])

  const buildModelChartOption = useCallback(
    (tokens: ChartThemeTokens) => {
      const names = topChartModels.map((m) =>
        m.model_name.length > 22 ? `${m.model_name.slice(0, 20)}…` : m.model_name
      )
      const fullNames = topChartModels.map((m) => m.model_name)
      const iconUrls = fullNames.map((n) => getModelIconUrl(n, tokens.axisText))
      const iconRich: Record<string, { backgroundColor: { image: string }; width: number; height: number }> = {}
      iconUrls.forEach((url, i) => {
        if (url) iconRich[`i${i}`] = { backgroundColor: { image: url }, width: 12, height: 12 }
      })
      const reqs = topChartModels.map((m) => m.total_requests)
      const rates = topChartModels.map((m) => Number(m.success_rate.toFixed(1)))

      return {
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
          backgroundColor: tokens.tooltipBg,
          borderColor: tokens.tooltipBorder,
          textStyle: { color: tokens.tooltipText, fontSize: 12 },
          formatter: (params: Array<{ dataIndex: number; seriesName: string; value: number; marker: string }>) => {
            if (!Array.isArray(params) || params.length === 0) return ''
            const idx = params[0].dataIndex
            const item = topChartModels[idx]
            if (!item) return ''
            return [
              `<div style="display:flex;align-items:center;gap:6px;font-family:ui-monospace,monospace;font-weight:600;margin-bottom:4px">${iconUrls[idx] ? `<img src="${iconUrls[idx]}" style="width:14px;height:14px" />` : ''}${escapeHtml(fullNames[idx])}</div>`,
              `<div style="display:flex;justify-content:space-between;gap:16px"><span>总请求</span><strong style="font-variant-numeric:tabular-nums">${item.total_requests.toLocaleString('zh-CN')}</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:16px"><span>成功率</span><strong style="font-variant-numeric:tabular-nums">${item.success_rate.toFixed(1)}%</strong></div>`,
              `<div style="display:flex;justify-content:space-between;gap:16px"><span>失败 / 空回复</span><strong style="font-variant-numeric:tabular-nums">${item.failure_count.toLocaleString('zh-CN')} / ${item.empty_count.toLocaleString('zh-CN')}</strong></div>`,
            ].join('')
          },
        },
        legend: {
          top: 0,
          right: 0,
          itemWidth: 10,
          itemHeight: 10,
          textStyle: { color: tokens.axisText, fontSize: 11 },
        },
        grid: { left: 12, right: 16, top: 32, bottom: 24, containLabel: true },
        xAxis: {
          type: 'category',
          data: names,
          axisLabel: {
            color: tokens.axisText,
            fontSize: 11,
            rotate: names.length > 6 ? 22 : 0,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            formatter: (value: string, index: number) =>
              iconUrls[index] ? `{i${index}|} ${value}` : value,
            rich: iconRich,
          },
          axisLine: { lineStyle: { color: tokens.splitLine } },
          axisTick: { show: false },
        },
        yAxis: [
          {
            type: 'value',
            name: '请求量',
            nameTextStyle: { color: tokens.axisText, fontSize: 11 },
            axisLabel: { color: tokens.axisText, fontSize: 11 },
            splitLine: { lineStyle: { color: tokens.splitLine } },
          },
          {
            type: 'value',
            name: '成功率 %',
            min: 0,
            max: 100,
            nameTextStyle: { color: tokens.axisText, fontSize: 11 },
            axisLabel: { color: tokens.axisText, fontSize: 11, formatter: '{value}%' },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: '总请求',
            type: 'bar',
            barMaxWidth: 26,
            itemStyle: {
              color: tokens.primary,
              borderRadius: [4, 4, 0, 0],
            },
            data: reqs,
          },
          {
            name: '成功率',
            type: 'line',
            yAxisIndex: 1,
            smooth: true,
            symbol: 'circle',
            symbolSize: 6,
            lineStyle: { width: 2, color: tokens.emerald },
            itemStyle: { color: tokens.emerald },
            data: rates,
          },
        ],
      }
    },
    [topChartModels]
  )

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-28" />
          </div>
        </div>
        <Skeleton className="h-20 w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <TableSkeleton rows={6} columns={3} />
          <TableSkeleton rows={6} columns={3} />
        </div>
        <TableSkeleton rows={7} columns={6} />
      </div>
    )
  }

  const totalModelsCount = modelStats.length
  const totalFailuresCount = modelStats.reduce((sum, m) => sum + (m.failure_count || 0), 0)

  return (
    <div className="space-y-6">
      {/* ── Page Header ── */}
      <PageHeader
        title="日志分析"
        description="增量扫描与聚合全局调用日志，追踪头部用户消耗排行、模型成功率与空回复率"
        badge={
          syncStatus?.is_synced ? (
            <Badge variant="success" className="text-[11px] font-normal">
              已同步
            </Badge>
          ) : syncStatus?.is_initializing ? (
            <Badge variant="warning" className="text-[11px] font-normal">
              初始化中
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {syncStatus && !syncStatus.needs_initial_sync && !syncStatus.is_initializing && (
              <div className="relative" ref={dropdownRef}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowIntervalDropdown((v) => !v)}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Timer className="h-3.5 w-3.5 text-muted-foreground" />
                  {refreshInterval > 0 && countdown > 0 ? (
                    <span className="font-mono tabular-nums text-foreground">
                      {formatCountdown(countdown)}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">自动刷新</span>
                  )}
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                </Button>

                {showIntervalDropdown && (
                  <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-border bg-popover shadow-lg z-50 py-1">
                    <div className="px-2.5 py-1 text-[11px] text-muted-foreground border-b border-border">
                      自动处理频率
                    </div>
                    {[0, 10, 30, 60, 120, 300, 600].map((interval) => (
                      <button
                        key={interval}
                        type="button"
                        onClick={() => {
                          handleRefreshIntervalChange(interval)
                          setShowIntervalDropdown(false)
                        }}
                        className={cn(
                          'w-full text-left px-2.5 py-1.5 text-xs hover:bg-accent transition-colors flex items-center justify-between',
                          refreshInterval === interval && 'font-semibold text-foreground bg-accent/60'
                        )}
                      >
                        <span>{getIntervalLabel(interval)}</span>
                        {refreshInterval === interval && (
                          <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <Button
              size="sm"
              onClick={processLogs}
              disabled={processing || batchProcessing}
              className="h-8 gap-1.5 text-xs"
            >
              {processing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              处理新日志
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={resetAnalytics}
              disabled={batchProcessing}
              className="h-8 gap-1.5 text-xs text-red-600 dark:text-red-400 hover:text-red-600 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              重置
            </Button>
          </div>
        }
      />

      {/* ── Data Inconsistent Callout ── */}
      {syncStatus?.data_inconsistent && (
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="h-8 w-8 rounded-md border border-red-500/20 bg-red-500/10 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-red-600 dark:text-red-400">
                  日志游标不一致
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                  检测到上游日志表已被清理。当前记录游标 #{syncStatus.last_log_id}，数据库最大 ID 为 #{syncStatus.max_log_id}。
                </p>
              </div>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={autoResetInconsistent}
              className="h-8 text-xs shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
              自动修复重置
            </Button>
          </CardContent>
        </Card>
      )}

      {/* ── Initial Sync Progress Banner ── */}
      {syncStatus &&
        (syncStatus.needs_initial_sync || syncStatus.is_initializing) &&
        !syncStatus.data_inconsistent && (
          <Card
            className={cn(
              syncStatus.is_initializing
                ? 'border-primary/30 bg-primary/5'
                : 'border-amber-500/30 bg-amber-500/5'
            )}
          >
            <CardContent className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div
                    className={cn(
                      'h-8 w-8 rounded-md border flex items-center justify-center shrink-0 mt-0.5',
                      syncStatus.is_initializing
                        ? 'border-primary/20 bg-primary/10 text-primary'
                        : 'border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                    )}
                  >
                    <RefreshCw
                      className={cn('h-4 w-4', batchProcessing && 'animate-spin')}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        {syncStatus.is_initializing ? '正在同步历史日志...' : '需要初始化历史日志同步'}
                      </h3>
                      <span className="text-xs font-mono font-semibold tabular-nums text-foreground">
                        {displayProgress.toFixed(2)}%
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                      {syncStatus.is_initializing
                        ? `初始化截止游标 #${syncStatus.init_cutoff_id} · 已扫描至 #${syncStatus.last_log_id}`
                        : `库内共 ${formatNumber(syncStatus.total_logs_in_db)} 条日志 · 已处理 ${formatNumber(syncStatus.total_processed)} 条`}{' '}
                      · 剩余 {formatNumber(syncStatus.remaining_logs)} 条待处理
                    </p>
                    <div className="mt-2.5">
                      <Progress
                        value={displayProgress}
                        className="h-1.5"
                        indicatorClassName={
                          syncStatus.is_initializing ? 'bg-primary' : 'bg-amber-500'
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <Button
                    variant={syncStatus.is_initializing ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => batchProcessLogs(false)}
                    disabled={batchProcessing}
                    className="h-8 text-xs"
                  >
                    {batchProcessing ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    {batchProcessing
                      ? '同步中...'
                      : syncStatus.is_initializing
                        ? '继续同步'
                        : '开始同步'}
                  </Button>
                  {batchProcessing && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={stopBatchProcess}
                      className="h-8 text-xs"
                    >
                      停止
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

      {/* ── Telemetry Summary Strip ── */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border">
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">累计已处理日志</div>
            <div className="mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatNumber(state?.total_processed || 0)}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">最新游标 / 最大 ID</div>
            <div className="mt-1 text-sm sm:text-base font-mono font-semibold tracking-tight tabular-nums text-foreground truncate">
              #{formatNumber(state?.last_log_id || syncStatus?.last_log_id || 0)}
              {syncStatus?.max_log_id ? (
                <span className="text-xs font-normal text-muted-foreground">
                  {' '}
                  / #{formatNumber(syncStatus.max_log_id)}
                </span>
              ) : null}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">已统计模型 / 失败调用</div>
            <div className="mt-1 text-lg sm:text-xl font-semibold tracking-tight tabular-nums text-foreground">
              {formatNumber(totalModelsCount)}
              <span className="text-xs font-normal text-muted-foreground ml-1.5">
                ({formatNumber(totalFailuresCount)} 失败)
              </span>
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-[11px] font-medium text-muted-foreground">上次增量更新</div>
            <div className="mt-1 text-sm font-medium tabular-nums text-foreground truncate">
              {formatTimestamp(state?.last_processed_at || 0)}
            </div>
          </div>
        </div>
      </Card>

      {/* ── User Leaderboards (Click -> Right User Inspector Drawer) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Request Ranking */}
        <Card className="flex flex-col">
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-sm font-semibold">用户请求量排行</CardTitle>
              <CardDescription className="mt-1">
                累计调用次数 Top 10 · 点击用户展开右侧行为画像
              </CardDescription>
            </div>
            <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
              Top {requestRanking.length || 10}
            </Badge>
          </CardHeader>
          <CardContent className="pt-0 flex-1">
            {requestRanking.length > 0 ? (
              <div className="divide-y divide-border/60 rounded-lg border border-border overflow-hidden">
                {requestRanking.map((user, index) => {
                  const pct = (Number(user.request_count || 0) / maxRequestCount) * 100
                  return (
                    <button
                      key={user.user_id}
                      type="button"
                      onClick={() => inspectUser(user.user_id, user.username)}
                      className="group w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-accent/50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <RankBadge rank={index + 1} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">
                              {user.username || `用户 #${user.user_id}`}
                            </span>
                            <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                              #{user.user_id}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-full max-w-[200px] rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary/75 transition-all duration-300"
                              style={{ width: `${Math.max(pct, 3)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-semibold tabular-nums text-foreground">
                          {formatNumber(user.request_count)}
                        </div>
                        <div className="text-[10px] text-muted-foreground group-hover:text-foreground transition-colors">
                          查看画像 →
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            ) : (
              <EmptyState
                icon={Users}
                title="暂无请求排行数据"
                description="完成日志扫描处理后将在此展示头部活跃用户"
                className="py-10"
              />
            )}
          </CardContent>
        </Card>

        {/* Quota Ranking */}
        <Card className="flex flex-col">
          <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-sm font-semibold">用户额度消耗排行</CardTitle>
              <CardDescription className="mt-1">
                累计消耗额度 Top 10 · 点击用户展开右侧行为画像
              </CardDescription>
            </div>
            <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
              Top {quotaRanking.length || 10}
            </Badge>
          </CardHeader>
          <CardContent className="pt-0 flex-1">
            {quotaRanking.length > 0 ? (
              <div className="divide-y divide-border/60 rounded-lg border border-border overflow-hidden">
                {quotaRanking.map((user, index) => {
                  const pct = (Number(user.quota_used || 0) / maxQuotaUsed) * 100
                  return (
                    <button
                      key={user.user_id}
                      type="button"
                      onClick={() => inspectUser(user.user_id, user.username)}
                      className="group w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-accent/50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <RankBadge rank={index + 1} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">
                              {user.username || `用户 #${user.user_id}`}
                            </span>
                            <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                              #{user.user_id}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1 w-full max-w-[200px] rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500/80 transition-all duration-300"
                              style={{ width: `${Math.max(pct, 3)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatQuota(user.quota_used)}
                        </div>
                        <div className="text-[10px] text-muted-foreground group-hover:text-foreground transition-colors">
                          查看画像 →
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            ) : (
              <EmptyState
                icon={Users}
                title="暂无额度排行数据"
                description="完成日志扫描处理后将在此展示高消耗用户"
                className="py-10"
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── Top Models Volume & Success Rate Chart ── */}
      {topChartModels.length > 0 && (
        <Card>
          <CardHeader className="pb-2 flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
                热门模型吞吐与可用率分布
              </CardTitle>
              <CardDescription className="mt-1">
                请求量前 {topChartModels.length} 个模型的调用规模与成功率对比
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            <ThemedEChart buildOption={buildModelChartOption} height={260} />
          </CardContent>
        </Card>
      )}

      {/* ── Model Reliability Table ── */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground">模型可靠性明细</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              按模型维度汇总请求成功数、失败数与空回复占比
            </p>
          </div>
          {/* Threshold Legend */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              成功率 ≥ 95% / 空回复 ≤ 5%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              成功率 80-95% / 空回复 5-15%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              成功率 &lt; 80% / 空回复 &gt; 15%
            </span>
          </div>
        </div>

        <FilterToolbar
          rightSlot={
            <span className="text-xs text-muted-foreground tabular-nums">
              共 <strong className="font-medium text-foreground">{filteredModels.length}</strong> 个模型
            </span>
          }
        >
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              type="text"
              value={modelSearch}
              onChange={(e) => setModelSearch(e.target.value)}
              placeholder="搜索模型名称..."
              className="h-8 pl-8 pr-7 text-xs font-mono"
            />
            {modelSearch && (
              <button
                type="button"
                onClick={() => setModelSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Select
            value={modelSort}
            onChange={(e) => setModelSort(e.target.value as ModelSortKey)}
            className="h-8 w-40 text-xs"
          >
            <option value="requests_desc">按总请求量 (高→低)</option>
            <option value="failures_desc">按失败次数 (高→低)</option>
            <option value="success_asc">按成功率 (低→高)</option>
            <option value="empty_desc">按空回复率 (高→低)</option>
          </Select>
        </FilterToolbar>

        {filteredModels.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>模型名称</TableHead>
                <TableHead className="text-right">总请求</TableHead>
                <TableHead className="text-right">成功数</TableHead>
                <TableHead className="text-right">失败数</TableHead>
                <TableHead className="text-right">空回复数</TableHead>
                <TableHead className="text-right">成功率</TableHead>
                <TableHead className="text-right">空回复率</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredModels.map((model) => {
                const srTone =
                  model.success_rate >= 95
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : model.success_rate >= 80
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
                const erTone =
                  model.empty_rate <= 5
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : model.empty_rate <= 15
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'

                return (
                  <TableRow key={model.model_name}>
                    <TableCell className="font-mono text-xs font-medium max-w-[280px]">
                      <ModelName model={model.model_name} />
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums">
                      {formatNumber(model.total_requests)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatNumber(model.success_count)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right font-mono text-xs tabular-nums',
                        model.failure_count > 0
                          ? 'text-red-600 dark:text-red-400 font-medium'
                          : 'text-muted-foreground'
                      )}
                    >
                      {formatNumber(model.failure_count)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                      {formatNumber(model.empty_count)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span className={cn('text-xs font-semibold font-mono', srTone)}>
                        {model.success_rate.toFixed(1)}%
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span className={cn('text-xs font-medium font-mono', erTone)}>
                        {model.empty_rate.toFixed(1)}%
                      </span>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            icon={Box}
            title={modelSearch ? '未找到匹配的模型' : '暂无模型统计数据'}
            description={
              modelSearch
                ? '尝试缩短搜索关键字或清除过滤条件'
                : '请点击右上角「处理新日志」开始分析调用记录'
            }
            action={
              modelSearch ? (
                <Button variant="outline" size="sm" onClick={() => setModelSearch('')}>
                  清除搜索
                </Button>
              ) : undefined
            }
          />
        )}
      </div>

      {/* ── Confirm Dialog ── */}
      <Dialog
        open={confirmDialog.isOpen}
        onOpenChange={(open: boolean) => setConfirmDialog((prev) => ({ ...prev, isOpen: open }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmDialog.title}</DialogTitle>
            <DialogDescription>{confirmDialog.message}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
            >
              取消
            </Button>
            <Button
              size="sm"
              variant={confirmDialog.type === 'danger' ? 'destructive' : 'default'}
              onClick={confirmDialog.onConfirm}
            >
              确定
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function RankBadge({ rank }: { rank: number }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-mono font-semibold tabular-nums border',
        rank === 1
          ? 'bg-foreground text-background border-foreground'
          : rank <= 3
            ? 'bg-accent text-foreground border-foreground/20'
            : 'bg-muted/70 text-muted-foreground border-border'
      )}
    >
      {rank}
    </span>
  )
}
