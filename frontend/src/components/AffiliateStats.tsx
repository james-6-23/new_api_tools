import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  Users,
  Loader2,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronRight,
  TrendingUp,
  UserCheck,
  Receipt,
  CircleDollarSign,
  Wallet,
  X,
} from 'lucide-react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Input } from './ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'
import { StatCard } from './StatCard'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { cn } from '../lib/utils'
import {
  DATE_MIN,
  DATE_MAX,
  sanitizeDateInput,
  validateSingleDate,
  validateDateRange,
} from '../lib/date'

interface AffiliateRow {
  inviter_id: number
  inviter_username: string | null
  inviter_display_name: string | null
  aff_count: number
  invitee_count: number
  success_topup_count: number
  success_amount: number
  success_money: number
  last_topup_at: number | null
}

interface AffiliateSummary {
  total_inviters: number
  total_invitees: number
  total_topup_count: number
  total_amount: number
  total_money: number
}

interface PaginatedResponse {
  items: AffiliateRow[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

interface TopUpDetailRow {
  id: number
  user_id: number
  username: string | null
  amount: number
  money: number
  complete_time: number
  status: string
}

type SortBy =
  | 'success_money'
  | 'success_amount'
  | 'success_topup_count'
  | 'invitee_count'
  | 'last_topup_at'
  | 'aff_count'

const SORTABLE: Record<SortBy, string> = {
  success_money: '累计金额',
  success_amount: '累计额度',
  success_topup_count: '充值笔数',
  invitee_count: '充值人数',
  last_topup_at: '最近充值',
  aff_count: '邀请数',
}

const formatMoney = (n: number) => `¥${(n || 0).toFixed(2)}`
const formatAmount = (n: number) => (n || 0).toLocaleString('zh-CN')
const formatTime = (ts: number | null | undefined) =>
  ts
    ? new Date(ts * 1000).toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-'

export function AffiliateStats() {
  const { showToast } = useToast()
  const { token } = useAuth()
  const { inspectUser } = useInspector()

  const [rows, setRows] = useState<AffiliateRow[]>([])
  const [summary, setSummary] = useState<AffiliateSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [page, setPage] = useState(1)
  const pageSize = 20
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)

  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [sortBy, setSortBy] = useState<SortBy>('success_money')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailRows, setDetailRows] = useState<TopUpDetailRow[]>([])

  const dateRangeError = validateDateRange(startDate, endDate)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const buildParams = useCallback(() => {
    const p = new URLSearchParams()
    if (search) p.append('search', search)
    if (startDate) p.append('start_date', startDate)
    if (endDate) p.append('end_date', endDate)
    return p
  }, [search, startDate, endDate])

  const fetchList = useCallback(async () => {
    if (dateRangeError) return
    setLoading(true)
    try {
      const params = buildParams()
      params.append('page', String(page))
      params.append('page_size', String(pageSize))
      params.append('sort_by', sortBy)
      params.append('sort_dir', sortDir)
      const res = await fetch(`${apiUrl}/api/users/affiliate-stats?${params.toString()}`, {
        headers: authHeaders,
      })
      const data = await res.json()
      if (data.success) {
        const result: PaginatedResponse = data.data
        setRows(Array.isArray(result?.items) ? result.items : [])
        setTotal(typeof result?.total === 'number' ? result.total : 0)
        setTotalPages(typeof result?.total_pages === 'number' ? result.total_pages : 1)
      } else {
        showToast('error', data.error?.message || '获取邀请返利统计失败')
      }
    } catch (e) {
      console.error('Failed to fetch affiliate stats:', e)
      showToast('error', '网络错误，请重试')
    } finally {
      setLoading(false)
    }
  }, [apiUrl, authHeaders, buildParams, page, sortBy, sortDir, dateRangeError, showToast])

  const fetchSummary = useCallback(async () => {
    if (dateRangeError) return
    setSummaryLoading(true)
    try {
      const res = await fetch(
        `${apiUrl}/api/users/affiliate-stats/summary?${buildParams().toString()}`,
        { headers: authHeaders }
      )
      const data = await res.json()
      if (data.success) setSummary(data.data)
    } catch (e) {
      console.error('Failed to fetch affiliate summary:', e)
    } finally {
      setSummaryLoading(false)
    }
  }, [apiUrl, authHeaders, buildParams, dateRangeError])

  useEffect(() => {
    fetchList()
  }, [fetchList])
  useEffect(() => {
    fetchSummary()
  }, [fetchSummary])
  useEffect(() => {
    setPage(1)
    setExpandedId(null)
  }, [search, startDate, endDate, sortBy, sortDir])

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([fetchList(), fetchSummary()])
    setRefreshing(false)
    showToast('success', '数据已刷新')
  }

  const applySearch = () => setSearch(searchInput.trim())

  const resetFilters = () => {
    setSearchInput('')
    setSearch('')
    setStartDate('')
    setEndDate('')
  }

  const toggleSort = (col: SortBy) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortBy(col)
      setSortDir('desc')
    }
  }

  const toggleExpand = async (inviterId: number) => {
    if (expandedId === inviterId) {
      setExpandedId(null)
      setDetailRows([])
      return
    }
    if (dateRangeError) {
      showToast('error', dateRangeError)
      return
    }
    setExpandedId(inviterId)
    setDetailRows([])
    setDetailLoading(true)
    try {
      const p = new URLSearchParams()
      p.append('inviter_id', String(inviterId))
      p.append('status', 'success')
      p.append('page', '1')
      p.append('page_size', '10')
      if (startDate) p.append('start_date', startDate)
      if (endDate) p.append('end_date', endDate)
      const res = await fetch(`${apiUrl}/api/top-ups?${p.toString()}`, { headers: authHeaders })
      const data = await res.json()
      if (data.success && Array.isArray(data.data?.items)) {
        setDetailRows(data.data.items as TopUpDetailRow[])
      } else {
        setDetailRows([])
      }
    } catch (e) {
      console.error('Failed to fetch top-up details:', e)
      showToast('error', '获取明细失败')
    } finally {
      setDetailLoading(false)
    }
  }

  const sortIndicator = (col: SortBy) => {
    if (sortBy !== col) return null
    return <span className="ml-1 text-[11px] text-foreground">{sortDir === 'asc' ? '↑' : '↓'}</span>
  }

  const hasFilters = Boolean(search || startDate || endDate)

  return (
    <div className="space-y-5">
      <PageHeader
        title="邀请返利统计"
        description="按邀请人聚合被邀请用户的成功充值金额，用于核算返利与排查异常刷单"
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

      {/* Statistics Cards */}
      {summaryLoading && !summary ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          <StatCard
            title="有效邀请人"
            value={summary?.total_inviters || 0}
            subValue="产生被邀成交"
            icon={Users}
          />
          <StatCard
            title="被邀充值人数"
            value={summary?.total_invitees || 0}
            subValue="完成首充或续充"
            icon={UserCheck}
          />
          <StatCard
            title="成功充值笔数"
            value={summary?.total_topup_count || 0}
            subValue="已核销订单数"
            icon={Receipt}
          />
          <StatCard
            title="累计入账额度"
            value={formatAmount(summary?.total_amount || 0)}
            subValue="USD quota"
            icon={CircleDollarSign}
          />
          <StatCard
            title="累计实付金额"
            value={formatMoney(summary?.total_money || 0)}
            subValue="人民币实收合计"
            icon={Wallet}
            color="emerald"
          />
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="space-y-2">
        <FilterToolbar
          rightSlot={
            <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
              {total.toLocaleString('zh-CN')} 位邀请人
            </Badge>
          }
        >
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="搜索邀请人 username / 显示名..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applySearch()
              }}
              className="pl-8 h-8 text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <Input
              type="date"
              min={DATE_MIN}
              max={endDate && !validateSingleDate(endDate) ? endDate : DATE_MAX}
              value={startDate}
              onChange={(e) => setStartDate(sanitizeDateInput(e.target.value))}
              className={cn(
                'h-8 w-36 text-xs tabular-nums',
                dateRangeError && 'border-destructive focus-visible:ring-destructive'
              )}
              title="起始日期 (1970–2099)"
            />
            <span className="text-xs text-muted-foreground">至</span>
            <Input
              type="date"
              min={startDate && !validateSingleDate(startDate) ? startDate : DATE_MIN}
              max={DATE_MAX}
              value={endDate}
              onChange={(e) => setEndDate(sanitizeDateInput(e.target.value))}
              className={cn(
                'h-8 w-36 text-xs tabular-nums',
                dateRangeError && 'border-destructive focus-visible:ring-destructive'
              )}
              title="结束日期 (1970–2099)"
            />
            {dateRangeError && (
              <span className="text-xs text-destructive font-medium">{dateRangeError}</span>
            )}
          </div>
          <Button onClick={applySearch} size="sm" className="h-8 text-xs">
            搜索
          </Button>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            >
              <X className="h-3.5 w-3.5" />
              重置
            </Button>
          )}
        </FilterToolbar>

        {/* Quick Sort Strip */}
        <div className="flex items-center gap-1.5 flex-wrap text-xs text-muted-foreground px-0.5">
          <span className="text-[11px]">排序维度：</span>
          {(Object.keys(SORTABLE) as SortBy[]).map((col) => (
            <button
              key={col}
              type="button"
              onClick={() => toggleSort(col)}
              className={cn(
                'px-2 py-0.5 rounded-md border text-[11px] font-medium transition-colors',
                sortBy === col
                  ? 'bg-foreground text-background border-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-accent/50'
              )}
            >
              {SORTABLE[col]}
              {sortBy === col && (
                <span className="ml-0.5">{sortDir === 'asc' ? '↑' : '↓'}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading && rows.length === 0 ? (
        <TableSkeleton rows={6} columns={7} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="暂无邀请返利数据"
          description={
            hasFilters
              ? '当前检索词或日期范围内没有匹配的邀请充值记录'
              : '尚无产生被邀请用户成功充值的邀请人记录'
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
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-9"></TableHead>
                <TableHead>邀请人</TableHead>
                <TableHead
                  className="text-right cursor-pointer select-none hover:text-foreground"
                  onClick={() => toggleSort('aff_count')}
                >
                  邀请数{sortIndicator('aff_count')}
                </TableHead>
                <TableHead
                  className="text-right cursor-pointer select-none hover:text-foreground"
                  onClick={() => toggleSort('invitee_count')}
                >
                  充值人数{sortIndicator('invitee_count')}
                </TableHead>
                <TableHead
                  className="text-right cursor-pointer select-none hover:text-foreground"
                  onClick={() => toggleSort('success_topup_count')}
                >
                  充值笔数{sortIndicator('success_topup_count')}
                </TableHead>
                <TableHead
                  className="text-right cursor-pointer select-none hover:text-foreground"
                  onClick={() => toggleSort('success_amount')}
                >
                  累计额度{sortIndicator('success_amount')}
                </TableHead>
                <TableHead
                  className="text-right cursor-pointer select-none hover:text-foreground"
                  onClick={() => toggleSort('success_money')}
                >
                  累计金额{sortIndicator('success_money')}
                </TableHead>
                <TableHead
                  className="cursor-pointer select-none hover:text-foreground"
                  onClick={() => toggleSort('last_topup_at')}
                >
                  最近充值{sortIndicator('last_topup_at')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.flatMap((row) => {
                const isExpanded = expandedId === row.inviter_id
                const main = (
                  <TableRow
                    key={row.inviter_id}
                    className="cursor-pointer"
                    onClick={() => toggleExpand(row.inviter_id)}
                  >
                    <TableCell className="w-9">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            inspectUser(row.inviter_id, row.inviter_username || undefined)
                          }}
                          className="text-sm font-medium text-foreground hover:text-primary hover:underline underline-offset-4 text-left"
                          title="点击查看该邀请人用户画像"
                        >
                          {row.inviter_username || `#${row.inviter_id}`}
                        </button>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="font-mono tabular-nums">#{row.inviter_id}</span>
                          {row.inviter_display_name &&
                            row.inviter_display_name !== row.inviter_username && (
                              <span className="truncate max-w-[140px]">
                                · {row.inviter_display_name}
                              </span>
                            )}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell
                      className="text-right tabular-nums text-muted-foreground"
                      title="users.aff_count（NewAPI 自维护，仅作旁证）"
                    >
                      {row.aff_count.toLocaleString('zh-CN')}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.invitee_count.toLocaleString('zh-CN')}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.success_topup_count.toLocaleString('zh-CN')}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums text-xs sm:text-sm">
                      {formatAmount(row.success_amount)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoney(row.success_money)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                      {formatTime(row.last_topup_at)}
                    </TableCell>
                  </TableRow>
                )

                if (!isExpanded) return [main]

                const detail = (
                  <TableRow
                    key={`${row.inviter_id}-detail`}
                    className="bg-muted/20 hover:bg-muted/20"
                  >
                    <TableCell></TableCell>
                    <TableCell colSpan={7} className="py-3">
                      {detailLoading ? (
                        <div className="flex items-center text-xs text-muted-foreground py-2">
                          <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" />
                          正在加载被邀充值明细...
                        </div>
                      ) : detailRows.length === 0 ? (
                        <div className="text-xs text-muted-foreground py-2">
                          该邀请人名下暂无成功充值记录
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="text-[11px] text-muted-foreground tabular-nums">
                            最近 {detailRows.length} 条被邀请人成功充值（按完成时间倒序）
                          </div>
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="w-24">充值 ID</TableHead>
                                <TableHead>被邀请人</TableHead>
                                <TableHead className="text-right">额度</TableHead>
                                <TableHead className="text-right">实付金额</TableHead>
                                <TableHead>完成时间</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {detailRows.map((d) => (
                                <TableRow key={d.id}>
                                  <TableCell className="text-xs font-mono tabular-nums text-muted-foreground">
                                    #{d.id}
                                  </TableCell>
                                  <TableCell className="text-xs">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        inspectUser(d.user_id, d.username || undefined)
                                      }
                                      className="font-medium text-foreground hover:text-primary hover:underline underline-offset-4"
                                      title="点击查看被邀请人画像"
                                    >
                                      {d.username || `#${d.user_id}`}
                                    </button>
                                    <span className="text-[11px] font-mono tabular-nums text-muted-foreground ml-1.5">
                                      #{d.user_id}
                                    </span>
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-xs tabular-nums">
                                    {formatAmount(d.amount)}
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-xs font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                                    {formatMoney(d.money)}
                                  </TableCell>
                                  <TableCell className="text-xs text-muted-foreground tabular-nums">
                                    {formatTime(d.complete_time)}
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )
                return [main, detail]
              })}
            </TableBody>
          </Table>

          <PaginationBar
            page={page}
            totalPages={totalPages}
            total={total}
            onPageChange={setPage}
            loading={loading}
          />
        </>
      )}
    </div>
  )
}
