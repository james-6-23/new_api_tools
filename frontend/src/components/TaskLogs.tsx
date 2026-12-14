import { useState, useEffect, useCallback } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import {
  ListChecks,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Link2,
  Coins,
  Copy,
  Check,
  X,
  ArrowUpRight,
  AlertCircle,
  User,
  Globe,
} from 'lucide-react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'
import { Select } from './ui/select'
import { Input } from './ui/input'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import {
  PageHeader,
  FilterToolbar,
  EmptyState,
  PaginationBar,
} from './ui/page-shell'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetTitle,
  SheetDescription,
} from './ui/sheet'
import { StatCard } from './StatCard'
import { cn } from '../lib/utils'
import { ModelName } from './modelIcons'

interface TaskRecord {
  id: number
  task_id: string
  platform: string
  user_id: number
  username: string
  channel_id: number
  task_group: string
  quota: number
  action: string
  status: string
  progress: string
  fail_reason: string
  submit_time: number
  start_time: number
  finish_time: number
}

interface RelatedLog {
  id: number
  created_at: number
  type: number
  model_name: string
  quota: number
  token_name: string
  content: string
  ip: string
  match_type: 'exact' | 'heuristic'
}

interface RelatedLogsBundle {
  logs: RelatedLog[]
  exact: number
  heuristic: number
}

interface StatusStat {
  status: string
  count: number
  quota: number
}

interface PlatformStat {
  platform: string
  count: number
}

const STATUS_META: Record<
  string,
  { label: string; variant: 'success' | 'destructive' | 'warning' | 'secondary' }
> = {
  SUCCESS: { label: '成功', variant: 'success' },
  FAILURE: { label: '失败', variant: 'destructive' },
  IN_PROGRESS: { label: '进行中', variant: 'warning' },
  QUEUED: { label: '排队中', variant: 'warning' },
  SUBMITTED: { label: '已提交', variant: 'warning' },
  NOT_START: { label: '未开始', variant: 'secondary' },
  UNKNOWN: { label: '未知', variant: 'secondary' },
}

export function TaskLogs() {
  const { showToast } = useToast()
  const { token } = useAuth()
  const { inspectUser, inspectIP } = useInspector()

  const [tasks, setTasks] = useState<TaskRecord[]>([])
  const [byStatus, setByStatus] = useState<StatusStat[]>([])
  const [byPlatform, setByPlatform] = useState<PlatformStat[]>([])
  const [loading, setLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)

  const [usernameSearch, setUsernameSearch] = useState('')
  const [taskIdSearch, setTaskIdSearch] = useState('')
  const [platformFilter, setPlatformFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  // Slide-over Sheet detail state + cached related logs map
  const [selectedTask, setSelectedTask] = useState<TaskRecord | null>(null)
  const [relatedCache, setRelatedCache] = useState<Map<number, RelatedLogsBundle | null>>(
    new Map()
  )
  const [copiedId, setCopiedId] = useState(false)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchStatistics = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/task-logs/statistics`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setByStatus(data.data.by_status || [])
        setByPlatform(data.data.by_platform || [])
      }
    } catch (error) {
      console.error('Failed to fetch task statistics:', error)
    } finally {
      setStatsLoading(false)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchTasks = useCallback(async () => {
    setLoading(true)
    setRelatedCache(new Map())
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
      })
      if (usernameSearch) params.append('username', usernameSearch)
      if (taskIdSearch.trim()) params.append('task_id', taskIdSearch.trim())
      if (platformFilter) params.append('platform', platformFilter)
      if (statusFilter) params.append('status', statusFilter)

      const response = await fetch(`${apiUrl}/api/task-logs?${params.toString()}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setTasks(data.data.items || [])
        setTotal(data.data.total || 0)
        setTotalPages(data.data.total_pages || 1)
      } else {
        showToast('error', data.message || '获取任务日志失败')
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Failed to fetch tasks:', error)
    } finally {
      setLoading(false)
    }
  }, [
    apiUrl,
    getAuthHeaders,
    page,
    pageSize,
    usernameSearch,
    taskIdSearch,
    platformFilter,
    statusFilter,
    showToast,
  ])

  useEffect(() => {
    fetchTasks()
  }, [fetchTasks])

  useEffect(() => {
    fetchStatistics()
  }, [fetchStatistics])

  useEffect(() => {
    setPage(1)
  }, [usernameSearch, taskIdSearch, platformFilter, statusFilter, pageSize])

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([fetchTasks(), fetchStatistics()])
    setRefreshing(false)
  }

  const fetchRelatedForTask = useCallback(
    async (task: TaskRecord, force = false) => {
      if (!force && relatedCache.has(task.id) && relatedCache.get(task.id) !== null) {
        return
      }
      setRelatedCache((prev) => {
        const next = new Map(prev)
        next.set(task.id, null)
        return next
      })
      try {
        const response = await fetch(`${apiUrl}/api/task-logs/${task.id}/related-logs`, {
          headers: getAuthHeaders(),
        })
        const data = await response.json()
        if (data.success) {
          setRelatedCache((prev) => {
            const next = new Map(prev)
            next.set(task.id, {
              logs: data.data.logs || [],
              exact: data.data.exact_count || 0,
              heuristic: data.data.heuristic_count || 0,
            })
            return next
          })
        } else {
          setRelatedCache((prev) => {
            const next = new Map(prev)
            next.set(task.id, { logs: [], exact: 0, heuristic: 0 })
            return next
          })
        }
      } catch (error) {
        console.error('Failed to fetch related logs:', error)
        setRelatedCache((prev) => {
          const next = new Map(prev)
          next.set(task.id, { logs: [], exact: 0, heuristic: 0 })
          return next
        })
      }
    },
    [apiUrl, getAuthHeaders, relatedCache]
  )

  const openTaskSheet = (task: TaskRecord) => {
    setSelectedTask(task)
    setCopiedId(false)
    void fetchRelatedForTask(task)
  }

  const handleCopyTaskId = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 1800)
    } catch {
      showToast('error', '复制失败')
    }
  }

  const formatQuota = (q: number) => `$${((Number(q) || 0) / 500000).toFixed(4)}`
  const formatQuotaSummary = (q: number) => `$${((Number(q) || 0) / 500000).toFixed(2)}`
  const formatTs = (ts: number) => {
    if (!ts || ts <= 0) return '-'
    return new Date(ts * 1000).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  }
  const duration = (t: TaskRecord) => {
    if (t.finish_time > 0 && t.submit_time > 0) {
      const d = Math.max(0, t.finish_time - t.submit_time)
      return d >= 60 ? `${Math.floor(d / 60)}m ${d % 60}s` : `${d}s`
    }
    return '-'
  }

  const statusBadge = (status: string) => {
    const meta = STATUS_META[status] || {
      label: status || '-',
      variant: 'secondary' as const,
    }
    return <Badge variant={meta.variant}>{meta.label}</Badge>
  }

  const statCount = (statuses: string[]) =>
    byStatus
      .filter((s) => statuses.includes(s.status))
      .reduce((sum, s) => sum + Number(s.count || 0), 0)

  const totalTasks = byStatus.reduce((sum, s) => sum + Number(s.count || 0), 0)
  const totalQuota = byStatus.reduce((sum, s) => sum + Number(s.quota || 0), 0)
  const successCount = statCount(['SUCCESS'])
  const failureCount = statCount(['FAILURE'])
  const inFlightCount = statCount(['IN_PROGRESS', 'QUEUED', 'SUBMITTED', 'NOT_START'])

  const hasFilters = Boolean(
    usernameSearch || taskIdSearch || platformFilter || statusFilter
  )

  const resetFilters = () => {
    setUsernameSearch('')
    setTaskIdSearch('')
    setPlatformFilter('')
    setStatusFilter('')
  }

  const activeRelated = selectedTask ? relatedCache.get(selectedTask.id) : undefined

  return (
    <div className="space-y-6">
      {/* ── Page Header ── */}
      <PageHeader
        title="任务日志"
        description="异步生成任务（生图 / 视频 / 音频）生命周期追踪，点击任意任务查看详情与关联计费日志"
        actions={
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
        }
      />

      {/* ── KPI Bento Strip ── */}
      {statsLoading && byStatus.length === 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            title="任务总数"
            value={totalTasks}
            subValue={inFlightCount > 0 ? `${inFlightCount.toLocaleString('zh-CN')} 进行/排队中` : '全部历史任务'}
            icon={ListChecks}
            className={cn(statusFilter === '' && 'ring-1 ring-foreground/15')}
            onClick={() => setStatusFilter('')}
          />
          <StatCard
            title="成功任务"
            value={successCount}
            subValue={
              totalTasks > 0
                ? `成功率 ${((successCount / totalTasks) * 100).toFixed(1)}%`
                : '点击筛选成功'
            }
            icon={CheckCircle2}
            color="emerald"
            className={cn(statusFilter === 'SUCCESS' && 'ring-1 ring-emerald-500/40')}
            onClick={() =>
              setStatusFilter((prev) => (prev === 'SUCCESS' ? '' : 'SUCCESS'))
            }
          />
          <StatCard
            title="失败任务"
            value={failureCount}
            subValue={
              totalTasks > 0
                ? `失败率 ${((failureCount / totalTasks) * 100).toFixed(1)}%`
                : '点击筛选失败'
            }
            icon={XCircle}
            color={failureCount > 0 ? 'red' : 'gray'}
            className={cn(statusFilter === 'FAILURE' && 'ring-1 ring-red-500/40')}
            onClick={() =>
              setStatusFilter((prev) => (prev === 'FAILURE' ? '' : 'FAILURE'))
            }
          />
          <StatCard
            title="累计消耗额度"
            value={formatQuotaSummary(totalQuota)}
            subValue="异步任务结算总额"
            icon={Coins}
          />
        </div>
      )}

      {/* ── Filter Toolbar ── */}
      <FilterToolbar
        rightSlot={
          hasFilters ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5 mr-1" />
              重置筛选
            </Button>
          ) : undefined
        }
      >
        <div className="relative w-full sm:w-44">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="text"
            value={usernameSearch}
            onChange={(e) => setUsernameSearch(e.target.value)}
            placeholder="搜索用户名..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <Input
          type="text"
          value={taskIdSearch}
          onChange={(e) => setTaskIdSearch(e.target.value)}
          placeholder="精确查找任务 ID..."
          className="h-8 w-full sm:w-52 text-xs font-mono"
          spellCheck={false}
        />

        <Select
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="h-8 w-36 text-xs"
        >
          <option value="">全部平台</option>
          {byPlatform.map((p) => (
            <option key={p.platform} value={p.platform}>
              {p.platform || '(未标注)'} ({p.count})
            </option>
          ))}
        </Select>

        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 w-32 text-xs"
        >
          <option value="">全部状态</option>
          {Object.entries(STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </Select>
      </FilterToolbar>

      {/* ── Tasks Table ── */}
      {loading ? (
        <TableSkeleton rows={8} columns={8} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title={hasFilters ? '没有符合筛选条件的任务' : '暂无异步任务记录'}
          description={
            hasFilters
              ? '请尝试调整筛选条件或重置搜索项'
              : 'NewAPI 产生异步生成任务（生图/视频/音频）后将自动记录在此'
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                清除筛选条件
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <Table className="min-w-[920px]">
            <TableHeader>
              <TableRow>
                <TableHead>任务 ID</TableHead>
                <TableHead>平台 / 操作</TableHead>
                <TableHead>用户</TableHead>
                <TableHead>状态</TableHead>
                <TableHead className="text-right">额度</TableHead>
                <TableHead>提交时间</TableHead>
                <TableHead className="text-right">耗时</TableHead>
                <TableHead>失败原因</TableHead>
                <TableHead className="w-[68px] text-right">详情</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.map((t) => {
                const isSelected = selectedTask?.id === t.id
                return (
                  <TableRow
                    key={t.id}
                    data-state={isSelected ? 'selected' : undefined}
                    className="cursor-pointer"
                    onClick={() => openTaskSheet(t)}
                  >
                    <TableCell>
                      <code
                        className="text-xs font-mono text-foreground"
                        title={t.task_id}
                      >
                        {t.task_id.length > 22
                          ? `${t.task_id.slice(0, 22)}…`
                          : t.task_id || `#${t.id}`}
                      </code>
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <span className="font-medium text-foreground">
                        {t.platform || '-'}
                      </span>
                      {t.action && (
                        <span className="text-muted-foreground font-mono">
                          {' '}
                          / {t.action}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {t.user_id > 0 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            inspectUser(t.user_id, t.username)
                          }}
                          className="group inline-flex items-center gap-1 text-xs font-medium text-foreground hover:text-primary transition-colors"
                          title="查看用户行为画像"
                        >
                          <span>{t.username || `用户 #${t.user_id}`}</span>
                          <span className="font-mono text-[11px] text-muted-foreground group-hover:text-primary/80">
                            #{t.user_id}
                          </span>
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {t.username || '-'}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {statusBadge(t.status)}
                        {t.progress &&
                          t.progress !== '100%' &&
                          t.status !== 'SUCCESS' &&
                          t.status !== 'FAILURE' && (
                            <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                              {t.progress}
                            </span>
                          )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs font-mono tabular-nums">
                      {formatQuota(t.quota)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                      {formatTs(t.submit_time)}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground font-mono tabular-nums">
                      {duration(t)}
                    </TableCell>
                    <TableCell
                      className="text-xs text-red-600 dark:text-red-400 max-w-[190px] truncate"
                      title={t.fail_reason}
                    >
                      {t.fail_reason || <span className="text-muted-foreground">-</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground">
                        日志
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </span>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>

          <PaginationBar
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={pageSize}
            pageSizeOptions={[20, 50, 100]}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            loading={loading}
          />
        </div>
      )}

      {/* ── Attribution Note ── */}
      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span>
          关联规则：「精确」匹配日志 <code className="font-mono">other</code> 字段内的{' '}
          <code className="font-mono">task_id</code>（结算/退款记录）；「推测」按
          用户 + 渠道 + 额度 + ±2 分钟时间窗匹配提交消费记录。
        </span>
      </p>

      {/* ── Slide-over Task Detail & Related Logs Sheet ── */}
      <Sheet
        open={Boolean(selectedTask)}
        onOpenChange={(open) => {
          if (!open) setSelectedTask(null)
        }}
      >
        <SheetContent side="right" className="sm:max-w-2xl">
          {selectedTask && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-2 pr-8 flex-wrap">
                  <SheetTitle className="text-sm font-semibold">异步任务详情</SheetTitle>
                  {statusBadge(selectedTask.status)}
                  {selectedTask.platform && (
                    <Badge variant="outline" className="text-[11px] font-mono font-normal">
                      {selectedTask.platform}
                      {selectedTask.action ? ` / ${selectedTask.action}` : ''}
                    </Badge>
                  )}
                </div>
                <SheetDescription className="flex items-center gap-2 pt-1">
                  <code className="text-xs font-mono text-foreground break-all">
                    {selectedTask.task_id || `#${selectedTask.id}`}
                  </code>
                  {selectedTask.task_id && (
                    <button
                      type="button"
                      onClick={() => handleCopyTaskId(selectedTask.task_id)}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-border bg-card text-muted-foreground hover:text-foreground transition-colors"
                      title="复制任务 ID"
                    >
                      {copiedId ? (
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-5">
                {/* Task Telemetry Grid */}
                <div className="rounded-lg border border-border bg-card overflow-hidden">
                  <div className="grid grid-cols-2 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border border-b border-border">
                    <div className="p-3">
                      <div className="text-[11px] text-muted-foreground">调用用户</div>
                      <div className="mt-1">
                        {selectedTask.user_id > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              const u = selectedTask
                              setSelectedTask(null)
                              inspectUser(u.user_id, u.username)
                            }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:text-primary transition-colors"
                          >
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="truncate">
                              {selectedTask.username || `用户 #${selectedTask.user_id}`}
                            </span>
                            <span className="font-mono text-muted-foreground">
                              #{selectedTask.user_id}
                            </span>
                            <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {selectedTask.username || '-'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-3">
                      <div className="text-[11px] text-muted-foreground">扣费额度</div>
                      <div className="mt-1 text-sm font-mono font-semibold tabular-nums text-foreground">
                        {formatQuota(selectedTask.quota)}
                      </div>
                    </div>

                    <div className="p-3 col-span-2 sm:col-span-1">
                      <div className="text-[11px] text-muted-foreground">渠道 / 分组</div>
                      <div className="mt-1 text-xs font-mono text-foreground tabular-nums">
                        #{selectedTask.channel_id || '-'}
                        {selectedTask.task_group && (
                          <span className="text-muted-foreground">
                            {' '}
                            · {selectedTask.task_group}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-border">
                    <div className="p-3">
                      <div className="text-[11px] text-muted-foreground">提交时间</div>
                      <div className="mt-1 text-xs font-mono tabular-nums text-foreground">
                        {formatTs(selectedTask.submit_time)}
                      </div>
                    </div>
                    <div className="p-3">
                      <div className="text-[11px] text-muted-foreground">完成时间</div>
                      <div className="mt-1 text-xs font-mono tabular-nums text-foreground">
                        {formatTs(selectedTask.finish_time)}
                      </div>
                    </div>
                    <div className="p-3 col-span-2 sm:col-span-1">
                      <div className="text-[11px] text-muted-foreground">总耗时 / 进度</div>
                      <div className="mt-1 text-xs font-mono tabular-nums text-foreground">
                        {duration(selectedTask)}
                        {selectedTask.progress && (
                          <span className="text-muted-foreground">
                            {' '}
                            ({selectedTask.progress})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Failure Reason Box */}
                {selectedTask.fail_reason && (
                  <div className="rounded-lg border border-red-500/25 bg-red-500/5 p-3.5 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                      <AlertCircle className="h-3.5 w-3.5" />
                      失败原因诊断
                    </div>
                    <pre className="text-xs font-mono text-foreground/90 whitespace-pre-wrap break-words leading-relaxed">
                      {selectedTask.fail_reason}
                    </pre>
                  </div>
                )}

                {/* Related Usage Logs Section */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link2 className="h-3.5 w-3.5 text-muted-foreground" />
                      <h3 className="text-xs font-semibold text-foreground">
                        关联计费日志
                      </h3>
                      {activeRelated && (
                        <>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            ({activeRelated.logs.length} 条)
                          </span>
                          {activeRelated.exact > 0 && (
                            <Badge variant="success" className="text-[10px] px-1.5 py-0">
                              精确 {activeRelated.exact}
                            </Badge>
                          )}
                          {activeRelated.heuristic > 0 && (
                            <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                              推测 {activeRelated.heuristic}
                            </Badge>
                          )}
                        </>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                      disabled={activeRelated === null || activeRelated === undefined}
                      onClick={() => void fetchRelatedForTask(selectedTask, true)}
                    >
                      <RefreshCw
                        className={cn(
                          'h-3 w-3 mr-1',
                          (activeRelated === null || activeRelated === undefined) &&
                            'animate-spin'
                        )}
                      />
                      重新匹配
                    </Button>
                  </div>

                  {activeRelated === null || activeRelated === undefined ? (
                    <div className="space-y-2.5">
                      <Skeleton className="h-20 w-full" />
                      <Skeleton className="h-20 w-full" />
                    </div>
                  ) : activeRelated.logs.length === 0 ? (
                    <EmptyState
                      icon={Link2}
                      title="未找到关联的使用日志"
                      description="精确匹配需日志 other 字段含 task_id；推测匹配需用户、渠道、额度与 ±2 分钟时间窗吻合"
                      className="py-8"
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {activeRelated.logs.map((log) => (
                        <div
                          key={log.id}
                          className="rounded-lg border border-border bg-card p-3.5 space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-muted-foreground tabular-nums">
                                #{log.id}
                              </span>
                              {log.type === 2 ? (
                                <Badge variant="success" className="text-[10px] px-1.5 py-0">
                                  消费
                                </Badge>
                              ) : log.type === 4 ? (
                                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                  退款
                                </Badge>
                              ) : (
                                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                                  类型 {log.type}
                                </Badge>
                              )}
                              {log.match_type === 'exact' ? (
                                <Badge variant="success" className="text-[10px] px-1.5 py-0">
                                  精确匹配
                                </Badge>
                              ) : (
                                <Badge
                                  variant="warning"
                                  className="text-[10px] px-1.5 py-0"
                                  title="按 用户+渠道+额度+时间窗 推测，非上游写入的关联"
                                >
                                  时间窗推测
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center gap-2.5 tabular-nums">
                              <span className="font-mono font-semibold text-foreground">
                                {formatQuota(log.quota)}
                              </span>
                              <span className="text-muted-foreground">
                                {formatTs(log.created_at)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-x-4 gap-y-1 flex-wrap text-muted-foreground">
                            <span>
                              模型:{' '}
                              <ModelName
                                model={log.model_name}
                                className="font-mono text-foreground align-middle"
                              />
                            </span>
                            <span>
                              令牌:{' '}
                              <span className="text-foreground">
                                {log.token_name || '-'}
                              </span>
                            </span>
                            {log.ip && (
                              <button
                                type="button"
                                onClick={() => {
                                  const ip = log.ip
                                  setSelectedTask(null)
                                  inspectIP(ip)
                                }}
                                className="inline-flex items-center gap-1 font-mono text-foreground hover:text-primary transition-colors"
                                title="查看 IP 画像"
                              >
                                <Globe className="h-3 w-3 text-muted-foreground" />
                                {log.ip}
                              </button>
                            )}
                          </div>

                          {log.content && (
                            <div className="rounded border border-border/70 bg-muted/30 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground break-words">
                              {log.content}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </SheetBody>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
