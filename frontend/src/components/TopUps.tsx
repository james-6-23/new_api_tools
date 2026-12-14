import { useState, useEffect, useCallback } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import {
  CreditCard,
  Loader2,
  RefreshCw,
  Copy,
  ExternalLink,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  Download,
  BarChart3,
  ListOrdered,
  ShieldCheck,
  AlertTriangle,
  RotateCcw,
  ArrowUpRight,
  Filter,
  X,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from './ui/card'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Select } from './ui/select'
import { Input } from './ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { StatCard } from './StatCard'
import { TopUpAnalytics } from './TopUpAnalytics'
import { TopUpAudit } from './TopUpAudit'
import { TopUpDetailSheet, type TopUpRecordLite } from './TopUpDetailSheet'
import {
  CompletionChip,
  DATE_PRESETS,
  PaymentMethodChip,
  PaymentProviderLabel,
  copyText,
  fmtDuration,
  matchDatePreset,
  resolveDatePreset,
  topUpStatusLabel,
  topUpStatusVariant,
  type DatePreset,
} from './topUpShared'
import { cn } from '../lib/utils'
import { useDebouncedValue } from '../lib/useDebouncedValue'
import {
  DATE_MIN,
  DATE_MAX,
  sanitizeDateInput,
  validateSingleDate,
  validateDateRange,
} from '../lib/date'

interface TopUpRecord {
  id: number
  user_id: number
  username: string | null
  amount: number
  money: number
  /** 按渠道归一后的实际入账 USD（Creem 的 amount 是 raw quota） */
  credited_usd?: number
  trade_no: string
  payment_method: string
  payment_provider: string
  create_time: number
  complete_time: number
  status: string
  status_bucket: string
  completion_seconds: number
  anomaly_reasons?: string[]
}

interface TopUpStatistics {
  success_credited_usd?: number
  avg_completion_secs?: number
  total_count: number
  total_amount: number
  total_money: number
  success_count: number
  success_amount: number
  success_money: number
  pending_count: number
  pending_amount: number
  pending_money: number
  failed_count: number
  failed_amount: number
  failed_money: number
  expired_count: number
  expired_amount: number
  expired_money: number
  unknown_count: number
  unknown_amount: number
  unknown_money: number
  /** amount 超出合理上限（溢出试探）而被排除在统计之外的订单数 */
  abnormal_amount_count?: number
}

interface PaginatedResponse {
  items: TopUpRecord[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

type StatusFilter = '' | 'pending' | 'success' | 'failed' | 'expired' | 'unknown'

/** 纯数字 → user_id 精确查；否则 → username 模糊查 */
function appendUserSearchParam(params: URLSearchParams, query: string) {
  const q = query.trim()
  if (!q) return
  if (/^\d+$/.test(q)) {
    params.append('user_id', q)
  } else {
    params.append('username', q)
  }
}

/** 从用户搜索框解析精确 user_id（仅纯数字时返回） */
function parseExactUserId(query: string): number | null {
  const q = query.trim()
  if (!/^\d+$/.test(q)) return null
  const n = Number(q)
  return Number.isFinite(n) && n > 0 ? n : null
}

interface UserQuotaIncomeSummary {
  user_id: number
  username: string
  paid_count: number
  paid_money: number
  paid_amount: number
  unsuccess_count: number
  unsuccess_money: number
  redemption_count: number
  redemption_quota_raw: number
  redemption_quota_usd: number
  net_paid_amount_usd: number
  total_income_usd: number
}

const getStatusLabel = topUpStatusLabel
const getStatusVariant = topUpStatusVariant

export function TopUps() {
  const { showToast } = useToast()
  const { token } = useAuth()
  const { inspectUser } = useInspector()

  const [activeTab, setActiveTab] = useState<'records' | 'analytics' | 'audit'>('records')
  const [records, setRecords] = useState<TopUpRecord[]>([])
  const [statistics, setStatistics] = useState<TopUpStatistics | null>(null)
  const [paymentMethods, setPaymentMethods] = useState<string[]>([])
  const [paymentProviders, setPaymentProviders] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('')
  const [paymentMethodFilter, setPaymentMethodFilter] = useState('')
  const [paymentProviderFilter, setPaymentProviderFilter] = useState('')
  const [tradeNoSearch, setTradeNoSearch] = useState('')
  const [usernameSearch, setUsernameSearch] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [userIncome, setUserIncome] = useState<UserQuotaIncomeSummary | null>(null)
  const [userIncomeLoading, setUserIncomeLoading] = useState(false)
  const [detail, setDetail] = useState<{ open: boolean; id: number | null; preview: TopUpRecordLite | null }>({
    open: false,
    id: null,
    preview: null,
  })

  const openDetail = (record: TopUpRecordLite) => setDetail({ open: true, id: record.id, preview: record })
  const activePreset = matchDatePreset(startDate, endDate)
  const applyPreset = (preset: DatePreset) => {
    if (activePreset === preset) {
      setStartDate('')
      setEndDate('')
      return
    }
    const r = resolveDatePreset(preset)
    setStartDate(r.start)
    setEndDate(r.end)
  }

  // 文本搜索防抖：输入停止 350ms 后再请求，避免每次按键触发 3 个接口
  const qUser = useDebouncedValue(usernameSearch)
  const qTrade = useDebouncedValue(tradeNoSearch)
  const exactUserId = parseExactUserId(qUser)
  const dateRangeError = validateDateRange(startDate, endDate)

  const hasActiveFilters = Boolean(
    statusFilter ||
      paymentMethodFilter ||
      paymentProviderFilter ||
      tradeNoSearch ||
      usernameSearch ||
      startDate ||
      endDate
  )

  const activeFilterChips: { key: string; label: string; value: string; clear: () => void }[] = []
  if (usernameSearch.trim())
    activeFilterChips.push({
      key: 'user',
      label: exactUserId != null ? '用户 ID' : '用户名',
      value: usernameSearch.trim(),
      clear: () => setUsernameSearch(''),
    })
  if (tradeNoSearch.trim())
    activeFilterChips.push({ key: 'trade', label: '交易号', value: tradeNoSearch.trim(), clear: () => setTradeNoSearch('') })
  if (statusFilter)
    activeFilterChips.push({ key: 'status', label: '状态', value: getStatusLabel(statusFilter), clear: () => setStatusFilter('') })
  if (paymentProviderFilter)
    activeFilterChips.push({ key: 'provider', label: '渠道', value: paymentProviderFilter, clear: () => setPaymentProviderFilter('') })
  if (paymentMethodFilter)
    activeFilterChips.push({ key: 'method', label: '方式', value: paymentMethodFilter, clear: () => setPaymentMethodFilter('') })
  if (startDate || endDate)
    activeFilterChips.push({
      key: 'date',
      label: '时间',
      value: activePreset
        ? DATE_PRESETS.find((p) => p.id === activePreset)?.label || `${startDate} ~ ${endDate}`
        : `${startDate || '…'} ~ ${endDate || '…'}`,
      clear: () => {
        setStartDate('')
        setEndDate('')
      },
    })

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  // Fetch payment methods/providers
  useEffect(() => {
    const fetchPaymentFilters = async () => {
      try {
        const [methodsRes, providersRes] = await Promise.all([
          fetch(`${apiUrl}/api/top-ups/payment-methods`, { headers: getAuthHeaders() }),
          fetch(`${apiUrl}/api/top-ups/payment-providers`, { headers: getAuthHeaders() }),
        ])
        const methodsData = await methodsRes.json()
        const providersData = await providersRes.json()
        setPaymentMethods(methodsData.success && Array.isArray(methodsData.data) ? methodsData.data : [])
        setPaymentProviders(providersData.success && Array.isArray(providersData.data) ? providersData.data : [])
      } catch (error) {
        console.error('Failed to fetch payment methods:', error)
      }
    }
    void fetchPaymentFilters()
  }, [apiUrl, getAuthHeaders])

  const fetchStatistics = useCallback(async () => {
    if (dateRangeError) return
    setStatsLoading(true)
    try {
      // 与列表共享筛选条件（状态除外），让顶部卡片随筛选联动
      const params = new URLSearchParams()
      if (paymentMethodFilter) params.append('payment_method', paymentMethodFilter)
      if (paymentProviderFilter) params.append('payment_provider', paymentProviderFilter)
      if (qTrade) params.append('trade_no', qTrade)
      appendUserSearchParam(params, qUser)
      if (startDate) params.append('start_date', startDate)
      if (endDate) params.append('end_date', endDate)
      const response = await fetch(`${apiUrl}/api/top-ups/statistics?${params.toString()}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) setStatistics(data.data)
    } catch (error) {
      console.error('Failed to fetch statistics:', error)
    } finally {
      setStatsLoading(false)
    }
  }, [
    apiUrl,
    getAuthHeaders,
    paymentMethodFilter,
    paymentProviderFilter,
    qTrade,
    qUser,
    startDate,
    endDate,
    dateRangeError,
  ])

  // 精确 user_id 筛选时拉取「实付 vs 兑换码」入账汇总
  const fetchUserIncome = useCallback(async () => {
    if (exactUserId == null) {
      setUserIncome(null)
      return
    }
    if (dateRangeError) return
    setUserIncomeLoading(true)
    try {
      const params = new URLSearchParams({ user_id: String(exactUserId) })
      if (startDate) params.append('start_date', startDate)
      if (endDate) params.append('end_date', endDate)
      const response = await fetch(`${apiUrl}/api/top-ups/user-income-summary?${params.toString()}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) setUserIncome(data.data)
      else setUserIncome(null)
    } catch (error) {
      console.error('Failed to fetch user income summary:', error)
      setUserIncome(null)
    } finally {
      setUserIncomeLoading(false)
    }
  }, [apiUrl, getAuthHeaders, exactUserId, startDate, endDate, dateRangeError])

  const fetchRecords = useCallback(async () => {
    if (dateRangeError) return
    setLoading(true)
    try {
      const params = new URLSearchParams({ page: page.toString(), page_size: pageSize.toString() })
      if (statusFilter) params.append('status', statusFilter)
      if (paymentMethodFilter) params.append('payment_method', paymentMethodFilter)
      if (paymentProviderFilter) params.append('payment_provider', paymentProviderFilter)
      if (qTrade) params.append('trade_no', qTrade)
      appendUserSearchParam(params, qUser)
      if (startDate) params.append('start_date', startDate)
      if (endDate) params.append('end_date', endDate)

      const response = await fetch(`${apiUrl}/api/top-ups?${params.toString()}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        const result: PaginatedResponse = data.data
        setRecords(Array.isArray(result?.items) ? result.items : [])
        setTotal(typeof result?.total === 'number' ? result.total : 0)
        setTotalPages(typeof result?.total_pages === 'number' ? result.total_pages : 1)
      } else {
        showToast('error', data.error?.message || '获取充值记录失败')
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Failed to fetch records:', error)
    } finally {
      setLoading(false)
    }
  }, [
    apiUrl,
    getAuthHeaders,
    page,
    pageSize,
    statusFilter,
    paymentMethodFilter,
    paymentProviderFilter,
    qTrade,
    qUser,
    startDate,
    endDate,
    dateRangeError,
    showToast,
  ])

  useEffect(() => {
    void fetchRecords()
  }, [fetchRecords])

  useEffect(() => {
    void fetchStatistics()
  }, [fetchStatistics])

  useEffect(() => {
    void fetchUserIncome()
  }, [fetchUserIncome])

  useEffect(() => {
    setPage(1)
  }, [statusFilter, paymentMethodFilter, paymentProviderFilter, qTrade, qUser, startDate, endDate])

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([fetchRecords(), fetchStatistics(), fetchUserIncome()])
    setRefreshing(false)
    showToast('success', '数据已刷新')
  }

  const handleResetFilters = () => {
    setStatusFilter('')
    setPaymentMethodFilter('')
    setPaymentProviderFilter('')
    setTradeNoSearch('')
    setUsernameSearch('')
    setStartDate('')
    setEndDate('')
  }

  const handleToggleStatus = (nextStatus: StatusFilter) => {
    setStatusFilter((prev) => (prev === nextStatus ? '' : nextStatus))
  }

  // 复用记录 tab 的过滤条件导出 CSV。
  // 当筛选为精确 user_id 时，后端导出含兑换码标注 + 剔除兑换后的统计摘要。
  const handleExport = async () => {
    if (exporting) return
    if (dateRangeError) {
      showToast('error', dateRangeError)
      return
    }
    setExporting(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter) params.append('status', statusFilter)
      if (paymentMethodFilter) params.append('payment_method', paymentMethodFilter)
      if (paymentProviderFilter) params.append('payment_provider', paymentProviderFilter)
      if (qTrade) params.append('trade_no', qTrade)
      appendUserSearchParam(params, qUser)
      if (startDate) params.append('start_date', startDate)
      if (endDate) params.append('end_date', endDate)

      const response = await fetch(`${apiUrl}/api/top-ups/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      const contentType = response.headers.get('Content-Type') || ''
      if (!response.ok || contentType.includes('application/json')) {
        let msg = '导出失败'
        try {
          const errBody = await response.json()
          msg = errBody?.error?.message || errBody?.message || msg
        } catch {
          /* not JSON */
        }
        showToast('error', msg)
        return
      }

      const blob = await response.blob()
      let filename =
        exactUserId != null
          ? `user_${exactUserId}_quota_income_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.csv`
          : `top_ups_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.csv`
      const cd = response.headers.get('Content-Disposition') || ''
      const match = cd.match(/filename="?([^"]+)"?/)
      if (match) filename = match[1]

      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      showToast(
        'success',
        exactUserId != null
          ? '用户额度明细已导出（含兑换码标注，实付已剔除兑换）'
          : '导出已开始下载'
      )
    } catch (error) {
      console.error('Export failed:', error)
      showToast('error', '网络错误，导出失败')
    } finally {
      setExporting(false)
    }
  }

  const copyTradeNo = async (tradeNo: string) => {
    try {
      await copyText(tradeNo)
      showToast('success', '交易号已复制')
    } catch {
      showToast('error', '复制失败')
    }
  }

  const formatTimestamp = (ts: number) =>
    ts
      ? new Date(ts * 1000).toLocaleString('zh-CN', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '-'
  /** 列表内短时间：同年省略年份，例如 12/12 22:04 */
  const formatShortTime = (ts: number) => {
    if (!ts) return '-'
    const d = new Date(ts * 1000)
    const sameYear = d.getFullYear() === new Date().getFullYear()
    return d.toLocaleString('zh-CN', {
      ...(sameYear ? {} : { year: 'numeric' as const }),
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }
  const formatAmount = (amount: number) => (amount || 0).toFixed(2)
  const formatMoney = (money: number) =>
    `¥${(money || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  return (
    <div className="space-y-5">
      <PageHeader
        title="充值管理"
        description="追踪用户充值订单流水、经营收益趋势与支付渠道异常审计"
        actions={
          <>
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
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={exporting}
              className="h-8 gap-1.5 text-xs"
              title={
                exactUserId != null
                  ? '导出该用户充值+兑换码明细（CSV 标注类型，实付剔除兑换额度）'
                  : '按当前筛选导出 CSV；输入用户 ID 可导出含兑换码标注的用户明细'
              }
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {exporting ? '导出中...' : exactUserId != null ? '导出用户明细' : '导出 CSV'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open('https://credit.linux.do/home', '_blank')}
              className="h-8 gap-1.5 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
              LINUX DO Credit
            </Button>
          </>
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'records' | 'analytics' | 'audit')}
        className="w-full"
      >
        <TabsList>
          <TabsTrigger value="records" className="gap-1.5">
            <ListOrdered className="h-3.5 w-3.5" />
            订单流水
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            收益分析
          </TabsTrigger>
          <TabsTrigger value="audit" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            渠道审计
          </TabsTrigger>
        </TabsList>

        {/* forceMount + data-state hide：切换 tab 保持状态与分页不丢失 */}
        <TabsContent
          value="records"
          forceMount
          className="data-[state=inactive]:hidden mt-4 space-y-4"
        >
          {/* Row 1: KPI Bento Cards */}
          {statsLoading && !statistics ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-[76px]" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                variant="compact"
                title="成功充值"
                value={`${(statistics?.success_count || 0).toLocaleString('zh-CN')} 笔`}
                subValue={formatMoney(statistics?.success_money || 0)}
                icon={CheckCircle2}
                color="emerald"
                className={cn(statusFilter === 'success' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
                onClick={() => handleToggleStatus('success')}
              />
              <StatCard
                variant="compact"
                title="待处理"
                value={`${(statistics?.pending_count || 0).toLocaleString('zh-CN')} 笔`}
                subValue={formatMoney(statistics?.pending_money || 0)}
                icon={Clock}
                color="amber"
                className={cn(statusFilter === 'pending' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
                onClick={() => handleToggleStatus('pending')}
              />
              <StatCard
                variant="compact"
                title="充值失败"
                value={`${(statistics?.failed_count || 0).toLocaleString('zh-CN')} 笔`}
                subValue={formatMoney(statistics?.failed_money || 0)}
                icon={XCircle}
                color="red"
                className={cn(statusFilter === 'failed' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
                onClick={() => handleToggleStatus('failed')}
              />
              <StatCard
                variant="compact"
                title="已过期"
                value={`${(statistics?.expired_count || 0).toLocaleString('zh-CN')} 笔`}
                subValue={formatMoney(statistics?.expired_money || 0)}
                icon={AlertTriangle}
                color="gray"
                className={cn(statusFilter === 'expired' && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03] hover:border-primary/60')}
                onClick={() => handleToggleStatus('expired')}
              />
            </div>
          )}

          {/* Row 2: Telemetry Summary Strip —— 与上方状态卡互补，不重复展示成功笔数/金额 */}
          {statsLoading && !statistics ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            (() => {
              const totalCount = statistics?.total_count || 0
              const successCount = statistics?.success_count || 0
              const successRate = totalCount > 0 ? (successCount / totalCount) * 100 : 0
              const aov = successCount > 0 ? (statistics?.success_money || 0) / successCount : 0
              const credited = statistics?.success_credited_usd ?? statistics?.success_amount ?? 0
              const avgSecs = statistics?.avg_completion_secs || 0
              return (
                <Card className="overflow-hidden">
                  <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border">
                    <div className="px-4 py-3" title="成功订单 / 全部订单">
                      <div className="text-[11px] font-medium text-muted-foreground">支付成功率</div>
                      <div className="mt-0.5 flex items-baseline gap-2">
                        <span
                          className={cn(
                            'text-base font-semibold tabular-nums',
                            totalCount === 0
                              ? 'text-foreground'
                              : successRate >= 80
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : successRate >= 50
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {successRate.toFixed(1)}%
                        </span>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {successCount.toLocaleString('zh-CN')} / {totalCount.toLocaleString('zh-CN')}
                          {(statistics?.unknown_count || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => handleToggleStatus('unknown')}
                              className="ml-1.5 font-medium text-amber-600 dark:text-amber-400 hover:underline"
                            >
                              {statistics?.unknown_count} 未知
                            </button>
                          )}
                          {(statistics?.abnormal_amount_count || 0) > 0 && (
                            <span
                              className="ml-1.5 font-medium text-rose-600 dark:text-rose-400 cursor-help"
                              title="这些订单的充值数量超出 NewAPI 可入账上限（≥ 2147483647），属于溢出试探单，不可能被正常入账，已从全部统计中排除；订单列表中仍可看到，并标记为「额度异常」"
                            >
                              已排除 {statistics?.abnormal_amount_count} 笔额度超限
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500/80 transition-all"
                          style={{ width: `${Math.min(100, successRate)}%` }}
                        />
                      </div>
                    </div>
                    <div className="px-4 py-3" title="成功充值实付金额 / 成功笔数">
                      <div className="text-[11px] font-medium text-muted-foreground">平均客单价</div>
                      <div className="mt-0.5 text-base font-semibold tabular-nums">{formatMoney(aov)}</div>
                      <div className="text-[11px] text-muted-foreground">仅统计成功订单</div>
                    </div>
                    <div className="px-4 py-3" title="成功订单按渠道归一后的实际入账额度（Creem 已从 raw quota 换算）">
                      <div className="text-[11px] font-medium text-muted-foreground">累计入账额度</div>
                      <div className="mt-0.5 text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        ${formatAmount(credited)}
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {credited > 0 ? `折合 ¥${((statistics?.success_money || 0) / credited).toFixed(2)} / $1` : '—'}
                      </div>
                    </div>
                    <div className="px-4 py-3" title="成功订单从创建到完成的平均耗时">
                      <div className="text-[11px] font-medium text-muted-foreground">平均到账耗时</div>
                      <div className="mt-0.5 text-base font-semibold tabular-nums">{fmtDuration(avgSecs)}</div>
                      <div className="text-[11px] text-muted-foreground">下单 → 支付完成</div>
                    </div>
                  </div>
                </Card>
              )
            })()
          )}

          {/* Single-User Income Breakdown (shown when filtering by exact user_id) */}
          {exactUserId != null && (
            <Card className="overflow-hidden">
              <CardHeader className="py-3 px-4 border-b border-border bg-muted/20 flex-row items-center justify-between space-y-0 gap-3 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <CardTitle className="text-xs font-semibold">单用户入账对账</CardTitle>
                  <button
                    type="button"
                    onClick={() => inspectUser(exactUserId, userIncome?.username || undefined)}
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-xs font-medium hover:border-foreground/30 transition-colors"
                    title="打开右侧用户详情抽屉"
                  >
                    <span>{userIncome?.username || `用户 #${exactUserId}`}</span>
                    <span className="text-muted-foreground font-mono tabular-nums">#{exactUserId}</span>
                    <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                  </button>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExport}
                  disabled={exporting}
                  className="h-7 px-2.5 text-xs gap-1.5"
                >
                  {exporting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Download className="h-3 w-3" />
                  )}
                  导出对账明细
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                {userIncomeLoading ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 p-4">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <Skeleton key={idx} className="h-16" />
                    ))}
                  </div>
                ) : userIncome ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-border">
                    <div className="px-4 py-3 space-y-0.5">
                      <div className="text-[11px] text-muted-foreground">在线成功充值</div>
                      <div className="text-base font-semibold tabular-nums">{userIncome.paid_count} 笔</div>
                      <div className="text-[11px] text-muted-foreground">已支付完成单</div>
                    </div>
                    <div className="px-4 py-3 space-y-0.5">
                      <div className="text-[11px] text-muted-foreground">实付金额合计</div>
                      <div className="text-base font-semibold tabular-nums text-foreground">
                        {formatMoney(userIncome.paid_money)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">剔除兑换码</div>
                    </div>
                    <div className="px-4 py-3 space-y-0.5">
                      <div className="text-[11px] text-muted-foreground">未成功订单</div>
                      <div className="text-base font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                        {userIncome.unsuccess_count ?? 0} 笔
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        {formatMoney(userIncome.unsuccess_money ?? 0)} (待付+过期)
                      </div>
                    </div>
                    <div className="px-4 py-3 space-y-0.5">
                      <div className="text-[11px] text-muted-foreground">兑换码核销</div>
                      <div className="text-base font-semibold tabular-nums">{userIncome.redemption_count} 次</div>
                      <div className="text-[11px] text-muted-foreground tabular-nums">
                        ${formatAmount(userIncome.redemption_quota_usd)} (非实付)
                      </div>
                    </div>
                    <div className="px-4 py-3 space-y-0.5">
                      <div className="text-[11px] text-muted-foreground">在线充值额度</div>
                      <div className="text-base font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        ${formatAmount(userIncome.net_paid_amount_usd)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">仅在线充值入账</div>
                    </div>
                    <div className="px-4 py-3 space-y-0.5">
                      <div className="text-[11px] text-muted-foreground">总入账额度</div>
                      <div className="text-base font-semibold tabular-nums">
                        ${formatAmount(userIncome.total_income_usd)}
                      </div>
                      <div className="text-[11px] text-muted-foreground">充值 + 兑换码</div>
                    </div>
                  </div>
                ) : (
                  <div className="px-4 py-6 text-xs text-muted-foreground text-center">
                    暂无该用户的入账统计数据
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Row 3: Compact Filter Toolbar */}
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
                value={usernameSearch}
                onChange={(e) => setUsernameSearch(e.target.value)}
                placeholder="用户名 / 用户ID精确查"
                className="h-8 pl-8 text-xs"
                spellCheck={false}
                autoComplete="off"
              />
            </div>

            <div className="relative w-full sm:w-48">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                type="text"
                value={tradeNoSearch}
                onChange={(e) => setTradeNoSearch(e.target.value)}
                placeholder="交易号精确/模糊搜索"
                className="h-8 pl-8 text-xs font-mono"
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
              <option value="success">成功</option>
              <option value="pending">待处理</option>
              <option value="failed">失败</option>
              <option value="expired">已过期</option>
              <option value="unknown">未知</option>
            </Select>

            <Select
              value={paymentProviderFilter}
              onChange={(e) => setPaymentProviderFilter(e.target.value)}
              className="h-8 text-xs w-[124px]"
            >
              <option value="">全部渠道</option>
              {paymentProviders.map((provider) => (
                <option key={provider} value={provider}>
                  {provider}
                </option>
              ))}
            </Select>

            <Select
              value={paymentMethodFilter}
              onChange={(e) => setPaymentMethodFilter(e.target.value)}
              className="h-8 text-xs w-[124px]"
            >
              <option value="">全部方式</option>
              {paymentMethods.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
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
                title="开始日期 (1970–2099)"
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
                title="结束日期 (1970–2099)"
              />
              <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5 h-8">
              {DATE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  aria-pressed={activePreset === p.id}
                  className={cn(
                    'px-2 h-7 text-[11px] font-medium rounded transition-colors whitespace-nowrap',
                    activePreset === p.id
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {p.label}
                </button>
              ))}
              </div>
              {dateRangeError && (
                <span className="text-xs text-destructive font-medium">{dateRangeError}</span>
              )}
            </div>
          </FilterToolbar>

          {/* 已生效筛选条件：可逐个移除 */}
          {activeFilterChips.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap text-xs -mt-1">
              <span className="text-muted-foreground">
                筛选结果 <strong className="font-semibold text-foreground tabular-nums">{total.toLocaleString('zh-CN')}</strong> 条：
              </span>
              {activeFilterChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="group inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-foreground hover:border-foreground/30 transition-colors"
                  title="移除该筛选条件"
                >
                  <span className="text-muted-foreground">{chip.label}</span>
                  <span className="font-medium max-w-[160px] truncate">{chip.value}</span>
                  <X className="h-3 w-3 text-muted-foreground group-hover:text-foreground" />
                </button>
              ))}
            </div>
          )}

          {/* Row 4: Records Table */}
          {loading && records.length === 0 ? (
            <TableSkeleton rows={8} columns={7} />
          ) : records.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="暂无充值记录"
              description="没有找到符合筛选条件的充值订单，请尝试调整筛选条件"
              action={
                hasActiveFilters ? (
                  <Button variant="outline" size="sm" onClick={handleResetFilters} className="h-8 text-xs">
                    清除筛选条件
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div
                className={cn(
                  'relative transition-opacity duration-200',
                  loading && 'opacity-60 pointer-events-none'
                )}
                aria-busy={loading}
              >
                {loading && (
                  <div className="absolute right-3 top-2.5 z-20 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground shadow-sm">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    加载中
                  </div>
                )}
                <Table className="min-w-[880px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[120px]">订单 / 时间</TableHead>
                      <TableHead>用户</TableHead>
                      <TableHead
                        className="text-right whitespace-nowrap"
                        title="上：用户实际支付金额（top_ups.money）；下：按支付渠道归一后的实际入账额度（Creem 的 amount 为 raw quota，已换算）"
                      >
                        实付 / 入账
                      </TableHead>
                      <TableHead>交易号</TableHead>
                      <TableHead className="whitespace-nowrap">支付方式</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>异常标记</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((record) => {
                      const bucket = record.status_bucket || record.status
                      const selected = detail.open && detail.id === record.id
                      const credited = record.credited_usd ?? record.amount
                      const anomalies = record.anomaly_reasons || []
                      return (
                        <TableRow
                          key={record.id}
                          className={cn(
                            'cursor-pointer',
                            selected && 'bg-primary/[0.06] hover:bg-primary/[0.08] shadow-[inset_2px_0_0_hsl(var(--primary))]',
                            anomalies.length > 0 && !selected && 'bg-amber-500/[0.03]'
                          )}
                          onClick={(e) => {
                            // 行内按钮（用户/筛选/复制）自行处理，不触发详情抽屉
                            if ((e.target as HTMLElement).closest('button')) return
                            openDetail(record)
                          }}
                        >
                          <TableCell className="whitespace-nowrap">
                            <div className="flex flex-col gap-0.5">
                              <button
                                type="button"
                                onClick={() => openDetail(record)}
                                className="w-fit font-mono text-xs tabular-nums text-foreground hover:text-primary hover:underline underline-offset-2"
                                title="查看订单详情"
                              >
                                #{record.id}
                              </button>
                              <span
                                className="text-[11px] text-muted-foreground tabular-nums"
                                title={`创建 ${formatTimestamp(record.create_time)}${
                                  record.complete_time > 0 ? `\n完成 ${formatTimestamp(record.complete_time)}` : ''
                                }`}
                              >
                                {formatShortTime(record.create_time)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <button
                                type="button"
                                onClick={() => inspectUser(record.user_id, record.username || undefined)}
                                className="group inline-flex items-center gap-1 text-left font-medium text-foreground hover:text-primary transition-colors w-fit max-w-full"
                                title="点击查看用户详情抽屉"
                              >
                                <span className="truncate max-w-[150px]">
                                  {record.username || `用户 #${record.user_id}`}
                                </span>
                                <ArrowUpRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                              </button>
                              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground whitespace-nowrap">
                                <span className="font-mono tabular-nums">ID {record.user_id}</span>
                                <button
                                  type="button"
                                  onClick={() => setUsernameSearch(String(record.user_id))}
                                  className="inline-flex items-center gap-0.5 rounded px-1 -mx-0.5 hover:bg-accent hover:text-foreground transition-colors"
                                  title="按此用户 ID 筛选订单与对账汇总"
                                >
                                  <Filter className="h-2.5 w-2.5" />
                                  <span>筛选</span>
                                </button>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <div className="flex flex-col items-end gap-0.5 tabular-nums">
                              <span className="font-mono font-semibold text-foreground" title="用户实际支付金额">
                                {formatMoney(record.money)}
                              </span>
                              <span
                                className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400"
                                title={
                                  record.credited_usd !== undefined && record.credited_usd !== record.amount
                                    ? `入账额度；原始 amount = ${record.amount}（已按渠道换算）`
                                    : '用户获得的入账额度'
                                }
                              >
                                +${formatAmount(credited)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            {record.trade_no ? (
                              <div className="inline-flex items-center gap-0.5 max-w-[190px] group/trade">
                                <span
                                  className="font-mono text-xs text-muted-foreground truncate"
                                  title={record.trade_no}
                                >
                                  {record.trade_no}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => copyTradeNo(record.trade_no)}
                                  className="opacity-0 group-hover/trade:opacity-100 focus-visible:opacity-100 p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-opacity shrink-0"
                                  title="复制交易号"
                                  aria-label="复制交易号"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <PaymentMethodChip method={record.payment_method} />
                              <PaymentProviderLabel provider={record.payment_provider} />
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <Badge variant={getStatusVariant(bucket)}>{getStatusLabel(bucket)}</Badge>
                              <CompletionChip
                                bucket={bucket}
                                completionSeconds={record.completion_seconds}
                                createTime={record.create_time}
                              />
                            </div>
                          </TableCell>
                          <TableCell>
                            {anomalies.length > 0 ? (
                              <div
                                className="flex items-center gap-1 max-w-[200px]"
                                title={anomalies.join('\n')}
                              >
                                <Badge variant="warning" className="font-normal text-[11px] truncate max-w-[150px]">
                                  {anomalies[0]}
                                </Badge>
                                {anomalies.length > 1 && (
                                  <span className="text-[11px] text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                                    +{anomalies.length - 1}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground/60">—</span>
                            )}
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
        </TabsContent>

        {/* 分析 tab */}
        <TabsContent value="analytics" forceMount className="data-[state=inactive]:hidden mt-4">
          <TopUpAnalytics active={activeTab === 'analytics'} />
        </TabsContent>

        {/* 审计 tab */}
        <TabsContent value="audit" forceMount className="data-[state=inactive]:hidden mt-4">
          <TopUpAudit active={activeTab === 'audit'} onOpenOrder={openDetail} />
        </TabsContent>
      </Tabs>

      <TopUpDetailSheet
        open={detail.open}
        topUpId={detail.id}
        preview={detail.preview}
        onOpenChange={(open) => setDetail((d) => ({ ...d, open }))}
        onFilterUser={(uid) => {
          setActiveTab('records')
          setUsernameSearch(String(uid))
        }}
        onOpenOrder={openDetail}
      />
    </div>
  )
}
