import { useState, useEffect, useCallback } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import {
  Trash2,
  Copy,
  Ticket,
  Loader2,
  RefreshCw,
  Filter,
  Search,
  AlertCircle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ArrowUpRight,
  Plus,
} from 'lucide-react'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Select } from './ui/select'
import { Input } from './ui/input'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { StatCard } from './StatCard'
import { cn } from '../lib/utils'
import {
  DATE_MIN,
  DATE_MAX,
  sanitizeDateInput,
  validateSingleDate,
  validateDateRange,
} from '../lib/date'

interface RedemptionCode {
  id: number
  key: string
  name: string
  quota: number
  created_time: number
  redeemed_time: number
  used_user_id: number
  used_username: string
  expired_time: number
  status: 'unused' | 'used' | 'expired'
}

interface RedemptionStatistics {
  total_count: number
  unused_count: number
  used_count: number
  expired_count: number
  total_quota: number
  unused_quota: number
  used_quota: number
  expired_quota: number
}

interface PaginatedResponse {
  items: RedemptionCode[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

type StatusFilter = '' | 'unused' | 'used' | 'expired'

/** 纯数字 → used_user_id 精确查；否则 → 使用人用户名模糊查 */
function appendUserSearchParam(params: URLSearchParams, query: string) {
  const q = query.trim()
  if (!q) return
  if (/^\d+$/.test(q)) {
    params.append('user_id', q)
  } else {
    params.append('username', q)
  }
}

interface RedemptionsProps {
  onOpenGenerator?: () => void
}

export function Redemptions({ onOpenGenerator }: RedemptionsProps = {}) {
  const { showToast } = useToast()
  const { token } = useAuth()
  const { inspectUser } = useInspector()

  const [codes, setCodes] = useState<RedemptionCode[]>([])
  const [statistics, setStatistics] = useState<RedemptionStatistics | null>(null)
  const [loading, setLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [nameFilter, setNameFilter] = useState('')
  const [userFilter, setUserFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [deleteDialog, setDeleteDialog] = useState<{
    open: boolean
    type: 'single' | 'batch'
    id?: number
  }>({ open: false, type: 'single' })
  const [deleting, setDeleting] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const hasActiveFilters = Boolean(nameFilter || userFilter || statusFilter || startDate || endDate)
  const dateRangeError = validateDateRange(startDate, endDate)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchStatistics = useCallback(async () => {
    if (dateRangeError) return
    setStatsLoading(true)
    try {
      const params = new URLSearchParams()
      if (startDate) params.append('start_date', startDate)
      if (endDate) params.append('end_date', endDate)
      const response = await fetch(
        `${apiUrl}/api/redemptions/statistics?${params.toString()}`,
        { headers: getAuthHeaders() }
      )
      const data = await response.json()
      if (data.success) setStatistics(data.data)
    } catch (error) {
      console.error('Failed to fetch statistics:', error)
    } finally {
      setStatsLoading(false)
    }
  }, [apiUrl, getAuthHeaders, startDate, endDate, dateRangeError])

  const fetchCodes = useCallback(async () => {
    if (dateRangeError) return
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
      })
      if (nameFilter) params.append('name', nameFilter)
      appendUserSearchParam(params, userFilter)
      if (statusFilter) params.append('status', statusFilter)
      if (startDate) params.append('start_date', startDate)
      if (endDate) params.append('end_date', endDate)

      const response = await fetch(`${apiUrl}/api/redemptions?${params.toString()}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        const result: PaginatedResponse = data.data
        setCodes(Array.isArray(result?.items) ? result.items : [])
        setTotal(typeof result?.total === 'number' ? result.total : 0)
        setTotalPages(typeof result?.total_pages === 'number' ? result.total_pages : 1)
      } else {
        showToast('error', data.error?.message || '获取兑换码失败')
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Failed to fetch codes:', error)
    } finally {
      setLoading(false)
    }
  }, [
    apiUrl,
    getAuthHeaders,
    page,
    pageSize,
    nameFilter,
    userFilter,
    statusFilter,
    startDate,
    endDate,
    dateRangeError,
    showToast,
  ])

  useEffect(() => {
    void fetchCodes()
  }, [fetchCodes])

  useEffect(() => {
    void fetchStatistics()
  }, [fetchStatistics])

  useEffect(() => {
    setPage(1)
  }, [nameFilter, userFilter, statusFilter, startDate, endDate])

  const formatTimestamp = (ts: number) => {
    if (!ts || ts <= 0) return '-'
    return new Date(ts * 1000).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const formatQuota = (quota: number) => `$${((quota || 0) / 500000).toFixed(2)}`

  const handleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(codes.map((c) => c.id)) : new Set())
  }

  const handleSelectOne = (id: number, checked: boolean) => {
    const newSelected = new Set(selectedIds)
    if (checked) newSelected.add(id)
    else newSelected.delete(id)
    setSelectedIds(newSelected)
  }

  const handleResetFilters = () => {
    setNameFilter('')
    setUserFilter('')
    setStatusFilter('')
    setStartDate('')
    setEndDate('')
  }

  const handleToggleStatus = (nextStatus: StatusFilter) => {
    setStatusFilter((prev) => (prev === nextStatus ? '' : nextStatus))
  }

  const confirmDelete = async () => {
    if (deleting) return
    setDeleting(true)
    try {
      if (deleteDialog.type === 'single' && deleteDialog.id) {
        const response = await fetch(`${apiUrl}/api/redemptions/${deleteDialog.id}`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
        })
        const data = await response.json()
        if (data.success) {
          showToast('success', '删除成功')
          selectedIds.delete(deleteDialog.id)
          setSelectedIds(new Set(selectedIds))
          void fetchCodes()
          void fetchStatistics()
        } else {
          showToast('error', data.error?.message || '删除失败')
        }
      } else if (deleteDialog.type === 'batch') {
        const response = await fetch(`${apiUrl}/api/redemptions/batch`, {
          method: 'DELETE',
          headers: getAuthHeaders(),
          body: JSON.stringify({ ids: Array.from(selectedIds) }),
        })
        const data = await response.json()
        if (data.success) {
          showToast('success', `成功删除 ${selectedIds.size} 个兑换码`)
          setSelectedIds(new Set())
          void fetchCodes()
          void fetchStatistics()
        } else {
          showToast('error', data.error?.message || '删除失败')
        }
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Delete error:', error)
    } finally {
      setDeleting(false)
      setDeleteDialog({ open: false, type: 'single' })
    }
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([fetchCodes(), fetchStatistics()])
    setRefreshing(false)
    showToast('success', '数据已刷新')
  }

  const copyToClipboard = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text)
        showToast('success', '兑换码已复制')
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
      showToast('success', '兑换码已复制')
    } catch {
      showToast('error', '复制失败')
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="兑换码库存"
        description="检索平台兑换码批次、追踪核销用户归属与批量清理库存"
        actions={
          <>
            {selectedIds.size > 0 && (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeleteDialog({ open: true, type: 'batch' })}
                className="h-8 gap-1.5 text-xs tabular-nums"
              >
                <Trash2 className="h-3.5 w-3.5" />
                删除选中 ({selectedIds.size})
              </Button>
            )}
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
            {onOpenGenerator && (
              <Button size="sm" onClick={onOpenGenerator} className="h-8 gap-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" />
                生成兑换码
              </Button>
            )}
          </>
        }
      />

      {/* KPI Bento Cards */}
      {statsLoading && !statistics ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <StatCard
            title="待核销库存"
            value={`${(statistics?.unused_count || 0).toLocaleString('zh-CN')} 个`}
            subValue={`面值 ${formatQuota(statistics?.unused_quota || 0)}`}
            icon={CheckCircle2}
            color="emerald"
            className={cn(statusFilter === 'unused' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
            onClick={() => handleToggleStatus('unused')}
          />
          <StatCard
            title="已核销使用"
            value={`${(statistics?.used_count || 0).toLocaleString('zh-CN')} 个`}
            subValue={`面值 ${formatQuota(statistics?.used_quota || 0)}`}
            icon={Ticket}
            color="gray"
            className={cn(statusFilter === 'used' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
            onClick={() => handleToggleStatus('used')}
          />
          <StatCard
            title="已过期失效"
            value={`${(statistics?.expired_count || 0).toLocaleString('zh-CN')} 个`}
            subValue={`面值 ${formatQuota(statistics?.expired_quota || 0)}`}
            icon={XCircle}
            color="red"
            className={cn(statusFilter === 'expired' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
            onClick={() => handleToggleStatus('expired')}
          />
        </div>
      )}

      {/* Telemetry Summary Strip */}
      {statsLoading && !statistics ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <Card className="overflow-hidden">
          <div
            className={cn(
              'grid divide-y sm:divide-y-0 sm:divide-x divide-border',
              userFilter.trim() ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-2'
            )}
          >
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-muted-foreground">兑换码总数量</div>
              <div className="mt-0.5 text-base font-semibold tabular-nums">
                {(statistics?.total_count || 0).toLocaleString('zh-CN')} 个
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-muted-foreground">总面额价值</div>
              <div className="mt-0.5 text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatQuota(statistics?.total_quota || 0)}
              </div>
            </div>
            {userFilter.trim() && (
              <div className="px-4 py-3">
                <div className="text-[11px] font-medium text-muted-foreground">当前筛选用户匹配</div>
                <div className="mt-0.5 text-base font-semibold tabular-nums">
                  {loading ? '-' : `${total.toLocaleString('zh-CN')} 个`}
                </div>
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Compact Filter Toolbar */}
      <FilterToolbar
        rightSlot={
          hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetFilters}
              className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重置
            </Button>
          ) : undefined
        }
      >
        <div className="relative w-full sm:w-48">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            type="text"
            value={nameFilter}
            onChange={(e) => setNameFilter(e.target.value)}
            placeholder="批次名称模糊搜索..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="relative w-full sm:w-48">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            type="text"
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            placeholder="核销用户名 / 用户ID"
            className="h-8 pl-8 text-xs"
            spellCheck={false}
            autoComplete="off"
          />
        </div>

        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="h-8 text-xs w-[112px]"
        >
          <option value="">全部状态</option>
          <option value="unused">未使用</option>
          <option value="used">已使用</option>
          <option value="expired">已过期</option>
        </Select>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Input
            type="date"
            min={DATE_MIN}
            max={endDate && !validateSingleDate(endDate) ? endDate : DATE_MAX}
            value={startDate}
            onChange={(e) => setStartDate(sanitizeDateInput(e.target.value))}
            className={cn(
              'h-8 text-xs w-[136px] tabular-nums',
              dateRangeError && 'border-destructive focus-visible:ring-destructive'
            )}
            title="创建开始日期 (1970–2099)"
          />
          <span className="text-xs text-muted-foreground">至</span>
          <Input
            type="date"
            min={startDate && !validateSingleDate(startDate) ? startDate : DATE_MIN}
            max={DATE_MAX}
            value={endDate}
            onChange={(e) => setEndDate(sanitizeDateInput(e.target.value))}
            className={cn(
              'h-8 text-xs w-[136px] tabular-nums',
              dateRangeError && 'border-destructive focus-visible:ring-destructive'
            )}
            title="创建结束日期 (1970–2099)"
          />
          {dateRangeError && (
            <span className="text-xs text-destructive font-medium">{dateRangeError}</span>
          )}
        </div>
      </FilterToolbar>

      {/* Codes Table / Mobile List */}
      {loading ? (
        <TableSkeleton rows={8} columns={8} />
      ) : codes.length === 0 ? (
        <EmptyState
          icon={Ticket}
          title="暂无兑换码"
          description="当前筛选条件下未找到任何兑换码，请尝试调整筛选条件或前往生成器创建"
          action={
            hasActiveFilters ? (
              <Button variant="outline" size="sm" onClick={handleResetFilters} className="h-8 text-xs">
                清除筛选条件
              </Button>
            ) : onOpenGenerator ? (
              <Button size="sm" onClick={onOpenGenerator} className="h-8 text-xs gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                批量生成兑换码
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden rounded-lg border border-border bg-card divide-y divide-border/70">
            {codes.map((code) => {
              const expired = code.expired_time > 0 && code.expired_time * 1000 < Date.now()
              return (
                <div key={code.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(code.id)}
                      onChange={(e) => handleSelectOne(code.id, e.target.checked)}
                      className="mt-1 rounded border-input w-4 h-4 accent-foreground"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-xs text-foreground truncate">
                          {code.name || '未命名批次'}
                        </span>
                        <Badge
                          variant={
                            code.status === 'unused'
                              ? 'success'
                              : code.status === 'used'
                                ? 'secondary'
                                : 'destructive'
                          }
                        >
                          {code.status === 'unused'
                            ? '未使用'
                            : code.status === 'used'
                              ? '已使用'
                              : '已过期'}
                        </Badge>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <code className="text-[11px] font-mono bg-muted/60 border border-border/70 px-1.5 py-0.5 rounded truncate flex-1">
                          {code.key}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(code.key)}
                          className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground shrink-0"
                          title="复制兑换码"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums">
                        <div>
                          <span className="text-muted-foreground">面额：</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-mono font-medium">
                            {formatQuota(code.quota)}
                          </span>
                        </div>
                        <div className="text-muted-foreground truncate">
                          {code.expired_time > 0 ? (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1',
                                expired && 'text-red-600 dark:text-red-400'
                              )}
                            >
                              {expired && <AlertCircle className="h-3 w-3" />}
                              {formatTimestamp(code.expired_time)}
                            </span>
                          ) : (
                            '永不过期'
                          )}
                        </div>
                        <div className="col-span-2 text-muted-foreground">
                          创建：{formatTimestamp(code.created_time)}
                        </div>
                        {code.used_user_id > 0 && (
                          <div className="col-span-2 flex items-center gap-2 pt-0.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() =>
                                inspectUser(code.used_user_id, code.used_username || undefined)
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:text-primary"
                            >
                              <span>{code.used_username || `用户 #${code.used_user_id}`}</span>
                              <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                            </button>
                            <button
                              type="button"
                              className="text-[11px] text-muted-foreground hover:text-foreground font-mono"
                              title="按此用户筛选"
                              onClick={() => setUserFilter(String(code.used_user_id))}
                            >
                              (筛选 #{code.used_user_id})
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleteDialog({ open: true, type: 'single', id: code.id })}
                      className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10 text-center">
                    <input
                      type="checkbox"
                      checked={selectedIds.size === codes.length && codes.length > 0}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="rounded border-input w-4 h-4 align-middle accent-foreground"
                    />
                  </TableHead>
                  <TableHead>兑换码 Key</TableHead>
                  <TableHead>批次名称</TableHead>
                  <TableHead className="text-right">面额 (USD)</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>核销用户</TableHead>
                  <TableHead className="text-right">创建时间</TableHead>
                  <TableHead className="text-right">有效期</TableHead>
                  <TableHead className="w-14 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {codes.map((code) => {
                  const expired = code.expired_time > 0 && code.expired_time * 1000 < Date.now()
                  return (
                    <TableRow
                      key={code.id}
                      data-state={selectedIds.has(code.id) ? 'selected' : undefined}
                    >
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(code.id)}
                          onChange={(e) => handleSelectOne(code.id, e.target.checked)}
                          className="rounded border-input w-4 h-4 align-middle accent-foreground"
                        />
                      </TableCell>
                      <TableCell>
                        <div className="inline-flex items-center gap-1.5 group">
                          <code className="text-xs font-mono bg-muted/60 border border-border/70 px-1.5 py-0.5 rounded text-foreground">
                            {code.key}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(code.key)}
                            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-opacity"
                            title="复制兑换码"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-xs text-foreground">
                        {code.name || '-'}
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                        {formatQuota(code.quota)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            code.status === 'unused'
                              ? 'success'
                              : code.status === 'used'
                                ? 'secondary'
                                : 'destructive'
                          }
                        >
                          {code.status === 'unused'
                            ? '未使用'
                            : code.status === 'used'
                              ? '已使用'
                              : '已过期'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {code.used_user_id > 0 ? (
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                inspectUser(code.used_user_id, code.used_username || undefined)
                              }
                              className="group inline-flex items-center gap-1 text-left font-medium text-foreground hover:text-primary transition-colors w-fit"
                              title="点击查看用户详情抽屉"
                            >
                              <span className="text-xs truncate max-w-[140px]">
                                {code.used_username || `用户 #${code.used_user_id}`}
                              </span>
                              <ArrowUpRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                            </button>
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span className="font-mono tabular-nums">ID: {code.used_user_id}</span>
                              <button
                                type="button"
                                onClick={() => setUserFilter(String(code.used_user_id))}
                                className="inline-flex items-center gap-0.5 hover:text-foreground transition-colors"
                                title="按此用户筛选兑换码"
                              >
                                <Filter className="h-2.5 w-2.5" />
                                <span>筛选</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                        {formatTimestamp(code.created_time)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                        {code.expired_time > 0 ? (
                          <span
                            className={cn(
                              'inline-flex items-center justify-end gap-1',
                              expired && 'text-red-600 dark:text-red-400'
                            )}
                          >
                            {expired && <AlertCircle className="w-3 h-3" />}
                            {formatTimestamp(code.expired_time)}
                          </span>
                        ) : (
                          '永不过期'
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() =>
                            setDeleteDialog({ open: true, type: 'single', id: code.id })
                          }
                          className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          title="删除兑换码"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>

          <PaginationBar
            page={page}
            totalPages={totalPages}
            total={total}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize)
              setPage(1)
            }}
            loading={loading}
          />
        </>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteDialog.open}
        onOpenChange={(open: boolean) => setDeleteDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>确认删除兑换码</DialogTitle>
            <DialogDescription>
              {deleteDialog.type === 'single'
                ? '确定要删除该兑换码吗？此操作将直接从数据库中移除且不可恢复。'
                : `确定要删除选中的 ${selectedIds.size} 个兑换码吗？此操作不可恢复。`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteDialog({ open: false, type: 'single' })}
              disabled={deleting}
            >
              取消
            </Button>
            <Button variant="destructive" size="sm" onClick={confirmDelete} disabled={deleting}>
              {deleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  删除中...
                </>
              ) : (
                '确认删除'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
