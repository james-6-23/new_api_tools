import { useState, useEffect, useCallback } from 'react'
import { useToast } from './Toast'
import { useAuth } from '../contexts/AuthContext'
import {
  Key,
  Loader2,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Tag,
  ShieldBan,
  ShieldCheck,
  Globe,
  Infinity as InfinityIcon,
  CalendarOff,
  X,
} from 'lucide-react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Select } from './ui/select'
import { Input } from './ui/input'
import { StatCard } from './StatCard'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { UserAnalysisDialog } from './UserAnalysisDialog'
import { TokenBatchDisableDialog } from './TokenBatchDisableDialog'
import { TokenAnalysisDialog } from './TokenAnalysisDialog'
import { cn } from '../lib/utils'
import { ModelName } from './modelIcons'

interface TokenRecord {
  id: number
  key: string
  name: string
  user_id: number
  username: string
  status: number
  quota: number
  used_quota: number
  remain_quota: number
  unlimited_quota: boolean
  models: string
  subnet: string
  group: string
  auto_groups?: string
  allow_user_quota_query?: boolean
  created_time: number
  accessed_time: number
  expired_time: number
  ip_count?: number
  request_count?: number
  ips?: string
}

type RiskFilter = '' | 'no_ip_limit' | 'never_expire' | 'unlimited' | 'leak'

interface TokenGroup {
  group_name: string
  token_count: number
  active_count: number
}

interface TokenStatistics {
  total: number
  active: number
  disabled: number
  expired: number
}

interface PaginatedResponse {
  items: TokenRecord[]
  total: number
  page: number
  page_size: number
  total_pages: number
}

type StatusFilter = '' | 'active' | 'disabled' | 'expired'

export function Tokens() {
  const { showToast } = useToast()
  const { token } = useAuth()

  const [tokens, setTokens] = useState<TokenRecord[]>([])
  const [statistics, setStatistics] = useState<TokenStatistics | null>(null)
  const [loading, setLoading] = useState(true)
  const [statsLoading, setStatsLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('')
  const [nameSearch, setNameSearch] = useState('')
  const [keySearch, setKeySearch] = useState('')
  const [groupFilter, setGroupFilter] = useState('')
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('')
  const [ipStats, setIpStats] = useState<Map<number, number>>(new Map())
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [bulkConfirm, setBulkConfirm] = useState(false)
  const [opLoading, setOpLoading] = useState(false)
  const [availableGroups, setAvailableGroups] = useState<TokenGroup[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [analysisDialogOpen, setAnalysisDialogOpen] = useState(false)
  const [batchDisableOpen, setBatchDisableOpen] = useState(false)
  const [tokenAnalysisOpen, setTokenAnalysisOpen] = useState(false)
  const [selectedToken, setSelectedToken] = useState<{ id: number; name: string } | null>(null)
  const [selectedUser, setSelectedUser] = useState<{ id: number; username: string } | null>(null)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchStatistics = useCallback(async () => {
    setStatsLoading(true)
    try {
      const response = await fetch(`${apiUrl}/api/tokens/statistics`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) setStatistics(data.data)
    } catch (error) {
      console.error('Failed to fetch token statistics:', error)
    } finally {
      setStatsLoading(false)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchGroups = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/tokens/groups`, { headers: getAuthHeaders() })
      const data = await response.json()
      if (data.success) setAvailableGroups(data.data || [])
    } catch (error) {
      console.error('Failed to fetch token groups:', error)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchTokens = useCallback(async () => {
    setLoading(true)
    setSelected(new Set())
    setBulkConfirm(false)
    try {
      if (riskFilter === 'leak') {
        const response = await fetch(
          `${apiUrl}/api/tokens/suspected-leaks?hours=24&min_ips=5&limit=100`,
          { headers: getAuthHeaders() }
        )
        const data = await response.json()
        if (data.success) {
          const items: TokenRecord[] = data.data || []
          setTokens(items)
          setTotal(items.length)
          setTotalPages(1)
          setIpStats(new Map(items.map((i) => [i.id, Number(i.ip_count) || 0])))
        } else {
          showToast('error', data.message || '获取疑似泄漏令牌失败')
        }
        return
      }

      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
      })
      if (statusFilter) params.append('status', statusFilter)
      if (nameSearch) params.append('name', nameSearch)
      if (keySearch.trim()) params.append('key', keySearch.trim())
      if (groupFilter) params.append('group', groupFilter)
      if (riskFilter) params.append('risk', riskFilter)

      const response = await fetch(`${apiUrl}/api/tokens?${params.toString()}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        const result: PaginatedResponse = data.data
        const items = result.items || []
        setTokens(items)
        setTotal(result.total)
        setTotalPages(result.total_pages)
        if (items.length > 0) {
          try {
            const idsParam = items.map((i) => i.id).join(',')
            const ipRes = await fetch(
              `${apiUrl}/api/tokens/ip-stats?hours=24&ids=${idsParam}`,
              { headers: getAuthHeaders() }
            )
            const ipData = await ipRes.json()
            if (ipData.success) {
              setIpStats(
                new Map(
                  (ipData.data || []).map((r: { token_id: number; ip_count: number }) => [
                    Number(r.token_id),
                    Number(r.ip_count),
                  ])
                )
              )
            }
          } catch {
            setIpStats(new Map())
          }
        } else {
          setIpStats(new Map())
        }
      } else {
        showToast('error', data.message || '获取令牌列表失败')
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Failed to fetch tokens:', error)
    } finally {
      setLoading(false)
    }
  }, [
    apiUrl,
    getAuthHeaders,
    page,
    pageSize,
    statusFilter,
    nameSearch,
    keySearch,
    groupFilter,
    riskFilter,
    showToast,
  ])

  useEffect(() => {
    fetchTokens()
  }, [fetchTokens])
  useEffect(() => {
    fetchStatistics()
  }, [fetchStatistics])
  useEffect(() => {
    fetchGroups()
  }, [fetchGroups])
  useEffect(() => {
    setPage(1)
  }, [statusFilter, nameSearch, keySearch, groupFilter, riskFilter])

  const batchOperate = async (op: 'disable' | 'enable', ids: number[]) => {
    if (ids.length === 0) return
    setOpLoading(true)
    try {
      const response = await fetch(`${apiUrl}/api/tokens/batch-${op}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ids }),
      })
      const data = await response.json()
      if (data.success) {
        const n = op === 'disable' ? data.data.disabled : data.data.enabled
        showToast('success', op === 'disable' ? `已禁用 ${n} 个令牌` : `已启用 ${n} 个令牌`)
        await Promise.all([fetchTokens(), fetchStatistics()])
      } else {
        showToast('error', data.message || '操作失败')
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Failed to batch operate tokens:', error)
    } finally {
      setOpLoading(false)
      setBulkConfirm(false)
    }
  }

  const toggleSelect = (id: number) => {
    setBulkConfirm(false)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = () => {
    setBulkConfirm(false)
    setSelected((prev) =>
      prev.size >= tokens.length ? new Set() : new Set(tokens.map((t) => t.id))
    )
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([fetchTokens(), fetchStatistics(), fetchGroups()])
    setRefreshing(false)
    showToast('success', '数据已刷新')
  }

  const resetFilters = () => {
    setStatusFilter('')
    setNameSearch('')
    setKeySearch('')
    setGroupFilter('')
    setRiskFilter('')
  }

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

  const formatQuota = (quota: number) => `$${(quota / 500000).toFixed(2)}`

  const isTokenExpired = (expiredTime: number) => {
    if (!expiredTime || expiredTime <= 0) return false
    return expiredTime * 1000 < Date.now()
  }

  const getStatusBadge = (record: TokenRecord) => {
    if (isTokenExpired(record.expired_time)) {
      return (
        <Badge variant="destructive" className="text-[11px]">
          已过期
        </Badge>
      )
    }
    if (record.status === 1) {
      return (
        <Badge variant="success" className="text-[11px]">
          启用
        </Badge>
      )
    }
    return (
      <Badge variant="secondary" className="text-[11px]">
        禁用
      </Badge>
    )
  }

  const ipCountOf = (t: TokenRecord) => t.ip_count ?? ipStats.get(t.id) ?? 0

  const getRiskBadges = (t: TokenRecord) => {
    const badges = []
    if (!t.subnet) {
      badges.push(
        <span
          key="noip"
          className="inline-flex items-center gap-1 text-[10px] leading-none px-1.5 py-0.5 rounded border border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400 whitespace-nowrap"
          title="未设置 IP 白名单"
        >
          <Globe className="w-2.5 h-2.5 shrink-0" />
          无IP限制
        </span>
      )
    }
    if (t.unlimited_quota) {
      badges.push(
        <span
          key="unlim"
          className="inline-flex items-center gap-1 text-[10px] leading-none px-1.5 py-0.5 rounded border border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400 whitespace-nowrap"
          title="无限额度"
        >
          <InfinityIcon className="w-2.5 h-2.5 shrink-0" />
          无限
        </span>
      )
    }
    if (!t.expired_time || t.expired_time <= 0) {
      badges.push(
        <span
          key="noexp"
          className="inline-flex items-center gap-1 text-[10px] leading-none px-1.5 py-0.5 rounded border border-border bg-muted/60 text-muted-foreground whitespace-nowrap"
          title="永不过期"
        >
          <CalendarOff className="w-2.5 h-2.5 shrink-0" />
          永久
        </span>
      )
    }
    return badges
  }

  const getIPCountCell = (t: TokenRecord) => {
    const n = ipCountOf(t)
    if (!n) return <span className="text-xs text-muted-foreground">-</span>
    return (
      <button
        type="button"
        onClick={() => {
          setSelectedToken({ id: t.id, name: t.name })
          setTokenAnalysisOpen(true)
        }}
        className={cn(
          'inline-flex items-center gap-1 text-xs font-mono font-medium tabular-nums px-1.5 py-0.5 rounded transition-colors hover:bg-accent',
          n >= 5
            ? 'text-red-600 dark:text-red-400 bg-red-500/10'
            : n >= 2
            ? 'text-amber-700 dark:text-amber-400'
            : 'text-muted-foreground'
        )}
        title={t.ips ? `来源 IP：${t.ips}（点击查看令牌分析）` : `24 小时内 ${n} 个来源 IP（点击查看详情）`}
      >
        {n}
        {n >= 5 && <AlertCircle className="w-3 h-3 shrink-0" />}
      </button>
    )
  }

  const hasFilters = Boolean(
    statusFilter || nameSearch || keySearch || groupFilter || riskFilter
  )

  return (
    <div className="space-y-5">
      <PageHeader
        title="令牌管理"
        description="审计全站 API Key 配额消耗、24h 多 IP 疑似泄漏信号与批量禁用控制"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBatchDisableOpen(true)}
              className="h-8 gap-1.5 text-xs border-red-500/25 text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400"
            >
              <ShieldBan className="h-3.5 w-3.5" />
              批量禁用
            </Button>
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

      {/* Statistics Cards */}
      {statsLoading && !statistics ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard
            title="总令牌"
            value={statistics?.total || 0}
            subValue="全站已签发密钥"
            icon={Key}
            onClick={() => setStatusFilter('')}
            className={cn(
              statusFilter === '' &&
                'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
            )}
          />
          <StatCard
            title="活跃令牌"
            value={statistics?.active || 0}
            subValue="状态正常可调用"
            icon={CheckCircle2}
            color="emerald"
            onClick={() => setStatusFilter(statusFilter === 'active' ? '' : 'active')}
            className={cn(
              statusFilter === 'active' &&
                'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
            )}
          />
          <StatCard
            title="禁用令牌"
            value={statistics?.disabled || 0}
            subValue="已被管理员或用户停用"
            icon={XCircle}
            color="red"
            onClick={() => setStatusFilter(statusFilter === 'disabled' ? '' : 'disabled')}
            className={cn(
              statusFilter === 'disabled' &&
                'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
            )}
          />
          <StatCard
            title="已过期"
            value={statistics?.expired || 0}
            subValue="超出有效期截止时间"
            icon={Clock}
            color="amber"
            onClick={() => setStatusFilter(statusFilter === 'expired' ? '' : 'expired')}
            className={cn(
              statusFilter === 'expired' &&
                'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
            )}
          />
        </div>
      )}

      {/* Filter Toolbar */}
      <FilterToolbar
        rightSlot={
          <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
            共 {total.toLocaleString('zh-CN')} 个
          </Badge>
        }
      >
        <div className="relative w-full sm:w-56">
          <Key className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="text"
            value={keySearch}
            onChange={(e) => setKeySearch(e.target.value)}
            placeholder="精确查找令牌 Key (sk-...)..."
            className="pl-8 pr-7 h-8 font-mono text-xs"
            spellCheck={false}
            autoComplete="off"
          />
          {keySearch && (
            <button
              type="button"
              onClick={() => setKeySearch('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              title="清除 Key"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-44">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            type="text"
            value={nameSearch}
            onChange={(e) => setNameSearch(e.target.value)}
            placeholder="搜索令牌名称..."
            className="pl-8 h-8 text-xs"
          />
        </div>

        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className="h-8 w-28 text-xs"
        >
          <option value="">全部状态</option>
          <option value="active">启用</option>
          <option value="disabled">禁用</option>
          <option value="expired">已过期</option>
        </Select>

        <Select
          value={groupFilter}
          onChange={(e) => setGroupFilter(e.target.value)}
          className="h-8 w-36 text-xs"
        >
          <option value="">全部分组</option>
          {availableGroups.map((g) => (
            <option key={g.group_name} value={g.group_name}>
              {g.group_name} ({g.token_count})
            </option>
          ))}
        </Select>

        <Select
          value={riskFilter}
          onChange={(e) => setRiskFilter(e.target.value as RiskFilter)}
          className="h-8 w-44 text-xs"
        >
          <option value="">全部风险维度</option>
          <option value="leak">疑似泄漏 (24h ≥5 IP)</option>
          <option value="no_ip_limit">无 IP 白名单</option>
          <option value="unlimited">无限额度</option>
          <option value="never_expire">永不过期</option>
        </Select>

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

      {/* Bulk Action Bar */}
      {selected.size > 0 && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2.5 px-3.5 py-2 rounded-lg border border-border bg-card/95 backdrop-blur shadow-sm">
          <span className="text-xs text-muted-foreground tabular-nums">
            已选 <strong className="font-semibold text-foreground">{selected.size}</strong> 个令牌
          </span>
          <div className="flex-1" />
          <Button
            variant="outline"
            size="sm"
            disabled={opLoading}
            onClick={() => batchOperate('enable', Array.from(selected))}
            className="h-8 text-xs border-emerald-500/25 text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-700 dark:text-emerald-400"
          >
            <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
            启用所选
          </Button>
          <Button
            variant="destructive"
            size="sm"
            disabled={opLoading}
            onClick={() => {
              if (!bulkConfirm) {
                setBulkConfirm(true)
                return
              }
              batchOperate('disable', Array.from(selected))
            }}
            className="h-8 text-xs tabular-nums"
          >
            {opLoading ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <ShieldBan className="h-3.5 w-3.5 mr-1.5" />
            )}
            {bulkConfirm ? `确认禁用 ${selected.size} 个?` : '禁用所选'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelected(new Set())
              setBulkConfirm(false)
            }}
            className="h-8 text-xs text-muted-foreground"
          >
            取消
          </Button>
        </div>
      )}

      {/* Tokens List / Table */}
      {loading && tokens.length === 0 ? (
        <TableSkeleton rows={8} columns={8} />
      ) : tokens.length === 0 ? (
        <EmptyState
          icon={Key}
          title="暂无匹配的令牌"
          description={
            hasFilters
              ? '没有找到符合筛选条件的令牌，请调整检索词或风险过滤项'
              : '数据库中尚无可见的 API 令牌记录'
          }
          action={
            hasFilters ? (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                重置筛选条件
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden rounded-lg border border-border bg-card divide-y divide-border/70">
            {tokens.map((t) => (
              <div key={t.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={selected.has(t.id)}
                      onChange={() => toggleSelect(t.id)}
                      className="mt-1 h-4 w-4 rounded border-input accent-foreground cursor-pointer shrink-0"
                    />
                    <div
                      className="min-w-0 cursor-pointer"
                      onClick={() => {
                        setSelectedToken({ id: t.id, name: t.name })
                        setTokenAnalysisOpen(true)
                      }}
                    >
                      <div className="text-sm font-medium truncate" title={t.name}>
                        {t.name || '-'}{' '}
                        <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                          #{t.id}
                        </span>
                      </div>
                      <code className="block mt-1 text-[11px] font-mono bg-muted/60 border border-border px-1.5 py-0.5 rounded truncate">
                        {t.key}
                      </code>
                    </div>
                  </div>
                  {getStatusBadge(t)}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {getRiskBadges(t)}
                  {ipCountOf(t) > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      24h IP: {getIPCountCell(t)}
                    </span>
                  )}
                  <div className="flex-1" />
                  {t.status === 1 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => batchOperate('disable', [t.id])}
                      disabled={opLoading}
                      className="h-7 px-2 text-xs border-red-500/25 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                    >
                      <ShieldBan className="w-3 h-3 mr-1" />
                      禁用
                    </Button>
                  ) : t.status === 2 ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => batchOperate('enable', [t.id])}
                      disabled={opLoading}
                      className="h-7 px-2 text-xs border-emerald-500/25 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                    >
                      <ShieldCheck className="w-3 h-3 mr-1" />
                      启用
                    </Button>
                  ) : null}
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs tabular-nums">
                  <div className="text-muted-foreground">
                    所属：
                    {t.user_id > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUser({
                            id: t.user_id,
                            username: t.username || `用户 #${t.user_id}`,
                          })
                          setAnalysisDialogOpen(true)
                        }}
                        className="ml-1 font-medium text-foreground hover:text-primary hover:underline underline-offset-4"
                      >
                        {t.username || `#${t.user_id}`}
                      </button>
                    ) : (
                      '-'
                    )}
                  </div>
                  <div className="text-muted-foreground">分组：{t.group || 'default'}</div>
                  <div className="col-span-2 text-muted-foreground">
                    额度：
                    {t.unlimited_quota ? (
                      <span className="text-foreground font-medium">无限</span>
                    ) : (
                      <>
                        总 <span className="font-mono">{formatQuota(t.quota)}</span> · 已用{' '}
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">
                          {formatQuota(t.used_quota)}
                        </span>
                      </>
                    )}
                  </div>
                  {t.models && (
                    <div
                      className="col-span-2 text-muted-foreground flex items-center gap-x-2 gap-y-1 flex-wrap min-w-0"
                      title={t.models}
                    >
                      <span className="shrink-0">模型：</span>
                      {(() => {
                        const list = t.models
                          .split(',')
                          .map((x) => x.trim())
                          .filter(Boolean)
                        return (
                          <>
                            {list.slice(0, 4).map((name) => (
                              <ModelName
                                key={name}
                                model={name}
                                className="font-mono max-w-[160px]"
                                iconClassName="h-3.5 w-3.5"
                              />
                            ))}
                            {list.length > 4 && <span className="shrink-0">+{list.length - 4}</span>}
                          </>
                        )
                      })()}
                    </div>
                  )}
                  <div className="text-muted-foreground">创建：{formatTimestamp(t.created_time)}</div>
                  <div className="text-muted-foreground">使用：{formatTimestamp(t.accessed_time)}</div>
                  {t.expired_time > 0 && (
                    <div
                      className={cn(
                        'col-span-2 text-muted-foreground flex items-center gap-1',
                        isTokenExpired(t.expired_time) && 'text-red-600 dark:text-red-400'
                      )}
                    >
                      {isTokenExpired(t.expired_time) && <AlertCircle className="w-3 h-3" />}
                      过期：{formatTimestamp(t.expired_time)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block">
            <Table className="min-w-[980px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[38px]">
                    <input
                      type="checkbox"
                      checked={tokens.length > 0 && selected.size >= tokens.length}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 rounded border-input accent-foreground cursor-pointer"
                      title="全选本页"
                    />
                  </TableHead>
                  <TableHead className="w-[60px]">ID</TableHead>
                  <TableHead className="min-w-[220px]">令牌</TableHead>
                  <TableHead>所属用户</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>风险标记</TableHead>
                  <TableHead
                    className="text-center whitespace-nowrap"
                    title="24 小时内去重来源 IP 数，≥5 疑似泄漏"
                  >
                    24h IP
                  </TableHead>
                  <TableHead className="text-right">额度消耗</TableHead>
                  <TableHead className="whitespace-nowrap">生命周期</TableHead>
                  <TableHead className="w-[80px] text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tokens.map((t) => {
                  const risks = getRiskBadges(t)
                  return (
                    <TableRow
                      key={t.id}
                      data-state={selected.has(t.id) ? 'selected' : undefined}
                    >
                      <TableCell>
                        <input
                          type="checkbox"
                          checked={selected.has(t.id)}
                          onChange={() => toggleSelect(t.id)}
                          className="h-4 w-4 rounded border-input accent-foreground cursor-pointer"
                        />
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        #{t.id}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <button
                            type="button"
                            className="font-medium text-sm truncate max-w-[160px] text-foreground hover:text-primary hover:underline underline-offset-4 text-left"
                            title={`点击分析令牌 ${t.name}`}
                            onClick={() => {
                              setSelectedToken({ id: t.id, name: t.name })
                              setTokenAnalysisOpen(true)
                            }}
                          >
                            {t.name || '-'}
                          </button>
                          {t.group && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-0.5 text-[10px] leading-none px-1.5 py-0.5 rounded border border-border bg-muted/50 text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors whitespace-nowrap font-mono"
                              onClick={() => setGroupFilter(t.group)}
                              title={`筛选分组: ${t.group}`}
                            >
                              <Tag className="w-2.5 h-2.5" />
                              {t.group}
                            </button>
                          )}
                          {t.auto_groups && (
                            <span
                              className="inline-flex items-center text-[10px] leading-none px-1.5 py-0.5 rounded border border-border bg-secondary text-muted-foreground whitespace-nowrap font-mono"
                              title={`自动回退分组链: ${t.auto_groups}`}
                            >
                              auto:{t.auto_groups}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="text-[11px] font-mono text-muted-foreground hover:text-foreground transition-colors"
                          onClick={() => {
                            setSelectedToken({ id: t.id, name: t.name })
                            setTokenAnalysisOpen(true)
                          }}
                          title="点击打开令牌调用与来源 IP 画像"
                        >
                          {t.key}
                        </button>
                      </TableCell>
                      <TableCell>
                        {t.user_id > 0 ? (
                          <button
                            type="button"
                            className="group/u inline-flex items-center gap-2 text-left"
                            onClick={() => {
                              setSelectedUser({
                                id: t.user_id,
                                username: t.username || `用户 #${t.user_id}`,
                              })
                              setAnalysisDialogOpen(true)
                            }}
                            title="查看用户分析画像"
                          >
                            <div className="h-6 w-6 rounded-md border border-border bg-muted/60 flex items-center justify-center text-[10px] font-semibold text-foreground shrink-0">
                              {(t.username || '#')[0]?.toUpperCase()}
                            </div>
                            <span className="font-medium text-xs sm:text-sm text-foreground group-hover/u:text-primary group-hover/u:underline underline-offset-4 whitespace-nowrap">
                              {t.username || `#${t.user_id}`}
                            </span>
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell>{getStatusBadge(t)}</TableCell>
                      <TableCell>
                        {risks.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1 max-w-[180px]">
                            {risks}
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">{getIPCountCell(t)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-col items-end text-xs font-mono tabular-nums">
                          {t.unlimited_quota ? (
                            <>
                              <span className="font-medium text-foreground">无限额度</span>
                              <span className="text-[11px] text-muted-foreground">
                                已用 {formatQuota(t.used_quota)}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="font-medium text-foreground">
                                已用 {formatQuota(t.used_quota)}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                总额 {formatQuota(t.quota)}
                              </span>
                            </>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-[11px] text-muted-foreground whitespace-nowrap tabular-nums">
                        <div className="space-y-0.5">
                          <div>
                            <span className="text-muted-foreground/70 mr-1.5">创建</span>
                            {formatTimestamp(t.created_time)}
                          </div>
                          <div>
                            <span className="text-muted-foreground/70 mr-1.5">使用</span>
                            {formatTimestamp(t.accessed_time)}
                          </div>
                          {t.expired_time > 0 && (
                            <div
                              className={cn(
                                'flex items-center gap-1',
                                isTokenExpired(t.expired_time) && 'text-red-600 dark:text-red-400'
                              )}
                            >
                              <span className="mr-0.5 opacity-75">过期</span>
                              {formatTimestamp(t.expired_time)}
                              {isTokenExpired(t.expired_time) && (
                                <AlertCircle className="w-3 h-3 shrink-0" />
                              )}
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {t.status === 1 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => batchOperate('disable', [t.id])}
                            disabled={opLoading}
                            className="h-7 px-2 text-xs text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400"
                            title="禁用该令牌"
                          >
                            <ShieldBan className="w-3.5 h-3.5 mr-1 shrink-0" />
                            禁用
                          </Button>
                        ) : t.status === 2 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => batchOperate('enable', [t.id])}
                            disabled={opLoading}
                            className="h-7 px-2 text-xs text-emerald-700 hover:bg-emerald-500/10 hover:text-emerald-700 dark:text-emerald-400"
                            title="重新启用该令牌"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 mr-1 shrink-0" />
                            启用
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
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
            onPageChange={setPage}
            loading={loading}
          />
        </>
      )}

      {/* Batch Disable Dialog */}
      <TokenBatchDisableDialog
        open={batchDisableOpen}
        onOpenChange={setBatchDisableOpen}
        onSuccess={() => {
          fetchTokens()
          fetchStatistics()
        }}
        onOpenToken={(tokenId, tokenName) => {
          setSelectedToken({ id: tokenId, name: tokenName })
          setTokenAnalysisOpen(true)
        }}
        onOpenUser={(userId, username) => {
          setSelectedUser({ id: userId, username })
          setAnalysisDialogOpen(true)
        }}
      />

      {/* Token Analysis Sheet Drawer */}
      {selectedToken && (
        <TokenAnalysisDialog
          open={tokenAnalysisOpen}
          onOpenChange={setTokenAnalysisOpen}
          tokenId={selectedToken.id}
          tokenName={selectedToken.name}
          onOpenUser={(userId, username) => {
            setSelectedUser({ id: userId, username })
            setAnalysisDialogOpen(true)
          }}
          onChanged={() => {
            fetchTokens()
            fetchStatistics()
          }}
        />
      )}

      {/* User Analysis Sheet Drawer */}
      {selectedUser && (
        <UserAnalysisDialog
          open={analysisDialogOpen}
          onOpenChange={setAnalysisDialogOpen}
          userId={selectedUser.id}
          username={selectedUser.username}
          source="user_management"
        />
      )}
    </div>
  )
}
