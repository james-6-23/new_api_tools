import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CreditCard,
  RefreshCw,
  Search,
  Users,
  DollarSign,
  TrendingUp,
  Layers,
  User,
  RotateCcw,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { StatCard } from './StatCard'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { ThemedEChart, ChartThemeTokens } from './ui/echart-box'
import { cn } from '../lib/utils'
import { PaymentMethodChip, PaymentProviderLabel } from './topUpShared'
import { PaymentMethodPicker } from './PaymentMethodPicker'

interface SubscriptionOverview {
  supported: boolean
  window_days: number
  total_plans: number
  enabled_plans: number
  total_subscriptions: number
  active_subscriptions: number
  expired_subscriptions: number
  active_quota_total: number
  active_quota_used: number
  total_orders: number
  paid_orders: number
  pending_orders: number
  failed_orders: number
  conversion_rate: number
  total_revenue: number
  window_revenue: number
  window_paid_orders: number
}

interface SubscriptionPlanItem {
  id: number
  title: string
  subtitle: string
  price_amount: number
  currency: string
  duration_unit: string
  duration_value: number
  enabled: boolean
  upgrade_group: string
  downgrade_group?: string
  total_amount: number
  quota_reset_period: string
  max_purchase_per_user: number
  allow_balance_pay?: boolean
  active_subscribers: number
  paid_orders: number
  total_revenue: number
}

interface SubscriptionOrderItem {
  id: number
  user_id: number
  username: string
  plan_id: number
  plan_title: string
  currency: string
  money: number
  trade_no: string
  payment_method: string
  payment_provider: string
  status: string
  status_bucket: 'paid' | 'pending' | 'failed' | 'other'
  create_time: number
  complete_time: number
}

interface UserSubscriptionItem {
  id: number
  user_id: number
  username: string
  plan_id: number
  plan_title: string
  amount_total: number
  amount_used: number
  usage_percent: number
  start_time: number
  end_time: number
  status: string
  effective_status: string
  source: string
  next_reset_time: number
  upgrade_group: string
  prev_user_group: string
  downgrade_group: string
}

interface SubTrendPoint {
  date: string
  total_orders: number
  paid_orders: number
  revenue: number
}

function formatQuotaUsd(q: number): string {
  if (!q || q <= 0) return '$0.00'
  return `$${(q / 500000).toFixed(2)}`
}

function formatTs(ts: number): string {
  if (!ts || ts <= 0) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', {
    year: '2-digit',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const DURATION_LABELS: Record<string, string> = {
  year: '年',
  month: '个月',
  day: '天',
  hour: '小时',
  custom: '自定义',
}

const RESET_LABELS: Record<string, string> = {
  never: '不重置',
  daily: '每日重置',
  weekly: '每周重置',
  monthly: '每月重置',
  custom: '自定义周期',
}

export function Subscriptions() {
  const { token } = useAuth()
  const { inspectUser } = useInspector()
  const { showToast } = useToast()

  const [windowDays, setWindowDays] = useState<7 | 30 | 90>(30)
  const [activeTab, setActiveTab] = useState<'orders' | 'subscribers' | 'plans'>('orders')

  const [overview, setOverview] = useState<SubscriptionOverview | null>(null)
  const [plans, setPlans] = useState<SubscriptionPlanItem[]>([])
  const [trends, setTrends] = useState<SubTrendPoint[]>([])

  // Orders pagination & filters
  const [orders, setOrders] = useState<SubscriptionOrderItem[]>([])
  const [ordersTotal, setOrdersTotal] = useState(0)
  const [ordersPages, setOrdersPages] = useState(1)
  const [orderPage, setOrderPage] = useState(1)
  const [orderPageSize, setOrderPageSize] = useState(20)
  const [orderStatus, setOrderStatus] = useState('')
  const [orderPlanId, setOrderPlanId] = useState('')
  const [orderMethod, setOrderMethod] = useState('')
  const [orderMethods, setOrderMethods] = useState<string[]>([])
  const [orderSearchInput, setOrderSearchInput] = useState('')
  const [orderSearch, setOrderSearch] = useState('')

  // Active subscribers pagination & filters
  const [subs, setSubs] = useState<UserSubscriptionItem[]>([])
  const [subsTotal, setSubsTotal] = useState(0)
  const [subsPages, setSubsPages] = useState(1)
  const [subPage, setSubPage] = useState(1)
  const [subPageSize, setSubPageSize] = useState(20)
  const [subStatus, setSubStatus] = useState('active')
  const [subPlanId, setSubPlanId] = useState('')
  const [subSearchInput, setSubSearchInput] = useState('')
  const [subSearch, setSubSearch] = useState('')

  const [loadingTop, setLoadingTop] = useState(true)
  const [loadingOrders, setLoadingOrders] = useState(true)
  const [loadingSubs, setLoadingSubs] = useState(true)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchTopData = useCallback(async () => {
    if (!token) return
    setLoadingTop(true)
    try {
      const [ovRes, plansRes, trendRes] = await Promise.all([
        fetch(`${apiUrl}/api/subscriptions/overview?days=${windowDays}`, { headers }).then((r) =>
          r.json()
        ),
        fetch(`${apiUrl}/api/subscriptions/plans`, { headers }).then((r) => r.json()),
        fetch(`${apiUrl}/api/subscriptions/trends?days=${windowDays}`, { headers }).then((r) =>
          r.json()
        ),
      ])
      if (ovRes.success) setOverview(ovRes.data)
      if (plansRes.success) setPlans(plansRes.data?.items || [])
      if (trendRes.success) setTrends(trendRes.data?.points || [])
    } catch {
      showToast('error', '获取订阅概览失败')
    } finally {
      setLoadingTop(false)
    }
  }, [apiUrl, headers, showToast, token, windowDays])

  const fetchOrders = useCallback(async () => {
    if (!token) return
    setLoadingOrders(true)
    try {
      const params = new URLSearchParams({
        page: String(orderPage),
        page_size: String(orderPageSize),
      })
      if (orderStatus) params.set('status', orderStatus)
      if (orderPlanId) params.set('plan_id', orderPlanId)
      if (orderMethod) params.set('payment_method', orderMethod)
      if (orderSearch) params.set('search', orderSearch)

      const res = await fetch(`${apiUrl}/api/subscriptions/orders?${params.toString()}`, {
        headers,
      }).then((r) => r.json())
      if (res.success && res.data) {
        setOrders(res.data.items || [])
        setOrdersTotal(Number(res.data.total || 0))
        setOrdersPages(Number(res.data.total_pages || 1))
      }
    } finally {
      setLoadingOrders(false)
    }
  }, [apiUrl, headers, orderMethod, orderPage, orderPageSize, orderPlanId, orderSearch, orderStatus, token])

  // 订阅订单出现过的支付方式（筛选下拉用）
  useEffect(() => {
    if (!token) return
    fetch(`${apiUrl}/api/subscriptions/payment-methods`, { headers })
      .then((r) => r.json())
      .then((res) => setOrderMethods(res.success && Array.isArray(res.data) ? res.data : []))
      .catch(() => setOrderMethods([]))
  }, [apiUrl, headers, token])

  const filterOrdersByMethod = (method: string) => {
    setOrderMethod((prev) => (prev === method ? '' : method))
    setOrderPage(1)
  }

  const fetchUserSubs = useCallback(async () => {
    if (!token) return
    setLoadingSubs(true)
    try {
      const params = new URLSearchParams({
        page: String(subPage),
        page_size: String(subPageSize),
      })
      if (subStatus) params.set('status', subStatus)
      if (subPlanId) params.set('plan_id', subPlanId)
      if (subSearch) params.set('search', subSearch)

      const res = await fetch(`${apiUrl}/api/subscriptions/active?${params.toString()}`, {
        headers,
      }).then((r) => r.json())
      if (res.success && res.data) {
        setSubs(res.data.items || [])
        setSubsTotal(Number(res.data.total || 0))
        setSubsPages(Number(res.data.total_pages || 1))
      }
    } finally {
      setLoadingSubs(false)
    }
  }, [apiUrl, headers, subPage, subPageSize, subPlanId, subSearch, subStatus, token])

  useEffect(() => {
    void fetchTopData()
  }, [fetchTopData])

  useEffect(() => {
    void fetchOrders()
  }, [fetchOrders])

  useEffect(() => {
    void fetchUserSubs()
  }, [fetchUserSubs])

  const handleRefreshAll = () => {
    void fetchTopData()
    void fetchOrders()
    void fetchUserSubs()
  }

  const hasTrendActivity = useMemo(
    () => trends.some((p) => p.total_orders > 0 || p.revenue > 0),
    [trends]
  )

  const buildTrendOption = useCallback(
    (t: ChartThemeTokens) => ({
      animationDuration: 300,
      grid: { top: 34, right: 48, bottom: 26, left: 48 },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 10,
        itemHeight: 6,
        textStyle: { color: t.axisText, fontSize: 11 },
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: t.tooltipBg,
        borderColor: t.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: t.tooltipText, fontSize: 12 },
      },
      xAxis: {
        type: 'category',
        data: trends.map((p) => p.date.slice(5)),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: t.axisText, fontSize: 11, hideOverlap: true },
      },
      yAxis: [
        {
          type: 'value',
          minInterval: 1,
          splitNumber: 4,
          splitLine: { lineStyle: { color: t.splitLine } },
          axisLabel: { color: t.axisText, fontSize: 11 },
        },
        {
          type: 'value',
          splitNumber: 4,
          splitLine: { show: false },
          axisLabel: {
            color: t.axisText,
            fontSize: 11,
            formatter: (v: number) => `${v}`,
          },
        },
      ],
      series: [
        {
          name: '支付成功笔数',
          type: 'bar',
          yAxisIndex: 0,
          barMaxWidth: 18,
          itemStyle: { color: t.primary, borderRadius: [3, 3, 0, 0] },
          data: trends.map((p) => p.paid_orders),
        },
        {
          name: '订阅收入',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.3,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { width: 2, color: t.emerald },
          itemStyle: { color: t.emerald },
          data: trends.map((p) => p.revenue),
        },
      ],
    }),
    [trends]
  )

  const quotaPoolPct =
    overview && overview.active_quota_total > 0
      ? ((overview.active_quota_used / overview.active_quota_total) * 100).toFixed(1)
      : '0.0'

  return (
    <div className="space-y-6">
      <PageHeader
        title="订阅套餐与订单审计"
        description="统一审计 NewAPI 订阅制套餐目录、支付订单转化率与生效用户订阅额度池使用率"
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setWindowDays(d)}
                  className={cn(
                    'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                    windowDays === d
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
              className="h-8 gap-1.5 text-xs"
              onClick={handleRefreshAll}
              disabled={loadingTop}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loadingTop && 'animate-spin')} />
              刷新
            </Button>
          </div>
        }
      />

      {overview && !overview.supported ? (
        <EmptyState
          icon={CreditCard}
          title="当前数据库未检测到订阅模块表"
          description="升级至支持 subscription_plans / subscription_orders / user_subscriptions 的 NewAPI 版本后即可使用"
        />
      ) : (
        <>
          {/* ── KPI Bento Row ── */}
          {loadingTop && !overview ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <StatCard
                title="生效中用户订阅"
                value={overview?.active_subscriptions || 0}
                subValue={`累计 ${overview?.total_subscriptions || 0} 份 · 已过期 ${overview?.expired_subscriptions || 0}`}
                icon={Users}
                color="emerald"
              />
              <StatCard
                title={`近 ${windowDays} 天订阅营收`}
                value={(overview?.window_revenue || 0).toLocaleString('zh-CN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
                subValue={`累计总营收 ${(overview?.total_revenue || 0).toFixed(2)} · 窗口 ${overview?.window_paid_orders || 0} 单`}
                icon={DollarSign}
              />
              <StatCard
                title="订单支付转化率"
                value={`${overview?.conversion_rate ?? 0}%`}
                subValue={`${overview?.paid_orders || 0} 成功 / ${overview?.pending_orders || 0} 待付 / ${overview?.failed_orders || 0} 失败`}
                icon={TrendingUp}
              />
              <StatCard
                title="生效额度池消耗率"
                value={`${quotaPoolPct}%`}
                subValue={`已用 ${formatQuotaUsd(overview?.active_quota_used || 0)} / 总额 ${formatQuotaUsd(overview?.active_quota_total || 0)}`}
                icon={Layers}
              />
            </div>
          )}

          {/* ── Daily Order & Revenue EChart ── */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">订阅订单与收入趋势</CardTitle>
              <CardDescription>近 {windowDays} 天每日支付成功笔数与订阅营收</CardDescription>
            </CardHeader>
            <CardContent className="pt-2">
              {loadingTop && trends.length === 0 ? (
                <Skeleton className="h-56 w-full" />
              ) : !hasTrendActivity ? (
                <EmptyState
                  icon={CreditCard}
                  title="近周期内暂无订阅订单流水"
                  description="用户发起或完成套餐订阅后将自动生成每日收入趋势"
                  className="h-52 border-none bg-muted/20"
                />
              ) : (
                <ThemedEChart buildOption={buildTrendOption} height={240} />
              )}
            </CardContent>
          </Card>

          {/* ── Tabs: Orders / Active Subscribers / Plans ── */}
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
            <TabsList>
              <TabsTrigger value="orders">
                订阅订单流水 ({ordersTotal.toLocaleString('zh-CN')})
              </TabsTrigger>
              <TabsTrigger value="subscribers">
                用户订阅明细 ({subsTotal.toLocaleString('zh-CN')})
              </TabsTrigger>
              <TabsTrigger value="plans">
                套餐目录与转化 ({plans.length})
              </TabsTrigger>
            </TabsList>

            {/* Tab 1: Orders */}
            <TabsContent value="orders" className="space-y-3">
              <FilterToolbar>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    setOrderPage(1)
                    setOrderSearch(orderSearchInput.trim())
                  }}
                  className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm"
                >
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={orderSearchInput}
                      onChange={(e) => setOrderSearchInput(e.target.value)}
                      placeholder="搜索用户名、用户 ID 或订单号..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <Button type="submit" variant="secondary" size="sm" className="h-8 text-xs">
                    搜索
                  </Button>
                </form>

                <Select
                  value={orderStatus}
                  onChange={(e) => {
                    setOrderStatus(e.target.value)
                    setOrderPage(1)
                  }}
                  className="h-8 w-32 text-xs"
                >
                  <option value="">全部状态</option>
                  <option value="paid">已支付</option>
                  <option value="pending">待支付</option>
                  <option value="failed">失败/取消</option>
                </Select>

                <Select
                  value={orderPlanId}
                  onChange={(e) => {
                    setOrderPlanId(e.target.value)
                    setOrderPage(1)
                  }}
                  className="h-8 w-40 text-xs"
                >
                  <option value="">全部套餐</option>
                  {plans.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.title || `套餐 #${p.id}`}
                    </option>
                  ))}
                </Select>

                <PaymentMethodPicker
                  value={orderMethod}
                  onChange={(v) => {
                    setOrderMethod(v)
                    setOrderPage(1)
                  }}
                  options={orderMethods}
                  placeholder="全部支付方式"
                  className="w-[168px]"
                />

                {(orderSearch || orderStatus || orderPlanId || orderMethod) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setOrderSearchInput('')
                      setOrderSearch('')
                      setOrderStatus('')
                      setOrderPlanId('')
                      setOrderMethod('')
                      setOrderPage(1)
                    }}
                    className="h-8 px-2.5 text-xs text-muted-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5 mr-1" />
                    重置
                  </Button>
                )}
              </FilterToolbar>

              {loadingOrders && orders.length === 0 ? (
                <TableSkeleton rows={6} columns={7} />
              ) : orders.length === 0 ? (
                <EmptyState
                  icon={CreditCard}
                  title="暂无匹配的订阅订单"
                  description="当前筛选条件下没有找到订阅支付记录"
                />
              ) : (
                <div className="space-y-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>订单号</TableHead>
                        <TableHead>用户</TableHead>
                        <TableHead>订阅套餐</TableHead>
                        <TableHead className="text-right">实付金额</TableHead>
                        <TableHead>支付渠道</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead className="text-right">创建 / 完成时间</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orders.map((o) => (
                        <TableRow key={o.id}>
                          <TableCell className="font-mono text-xs">
                            {o.trade_no || `#${o.id}`}
                          </TableCell>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() =>
                                inspectUser(o.user_id, o.username || `用户 #${o.user_id}`)
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium hover:text-primary transition-colors"
                            >
                              <User className="h-3 w-3 text-muted-foreground" />
                              <span>{o.username || `#${o.user_id}`}</span>
                              <span className="font-mono text-muted-foreground">#{o.user_id}</span>
                            </button>
                          </TableCell>
                          <TableCell className="text-xs font-medium">
                            {o.plan_title || `套餐 #${o.plan_id}`}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                            {o.currency || 'USD'} {o.money.toFixed(2)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {o.payment_method || o.payment_provider ? (
                              <div className="flex flex-col items-start gap-1">
                                <PaymentMethodChip
                                  method={o.payment_method}
                                  active={!!o.payment_method && orderMethod === o.payment_method}
                                  onClick={
                                    o.payment_method ? () => filterOrdersByMethod(o.payment_method) : undefined
                                  }
                                />
                                {o.payment_provider && o.payment_provider !== o.payment_method && (
                                  <PaymentProviderLabel provider={o.payment_provider} className="pl-0.5" />
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground/60">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {o.status_bucket === 'paid' ? (
                              <Badge variant="success">已支付</Badge>
                            ) : o.status_bucket === 'pending' ? (
                              <Badge variant="warning">待支付</Badge>
                            ) : (
                              <Badge variant="destructive">{o.status || '失败'}</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                            <div>{formatTs(o.create_time)}</div>
                            {o.complete_time > 0 && (
                              <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                                完成 {formatTs(o.complete_time)}
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  <PaginationBar
                    page={orderPage}
                    totalPages={ordersPages}
                    total={ordersTotal}
                    pageSize={orderPageSize}
                    onPageChange={setOrderPage}
                    onPageSizeChange={(s) => {
                      setOrderPageSize(s)
                      setOrderPage(1)
                    }}
                    loading={loadingOrders}
                  />
                </div>
              )}
            </TabsContent>

            {/* Tab 2: Active User Subscriptions */}
            <TabsContent value="subscribers" className="space-y-3">
              <FilterToolbar>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    setSubPage(1)
                    setSubSearch(subSearchInput.trim())
                  }}
                  className="flex items-center gap-2 flex-1 min-w-[200px] max-w-sm"
                >
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      value={subSearchInput}
                      onChange={(e) => setSubSearchInput(e.target.value)}
                      placeholder="搜索用户名或用户 ID..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <Button type="submit" variant="secondary" size="sm" className="h-8 text-xs">
                    搜索
                  </Button>
                </form>

                <Select
                  value={subStatus}
                  onChange={(e) => {
                    setSubStatus(e.target.value)
                    setSubPage(1)
                  }}
                  className="h-8 w-32 text-xs"
                >
                  <option value="">全部状态</option>
                  <option value="active">生效中</option>
                  <option value="expired">已过期</option>
                  <option value="cancelled">已取消/退款</option>
                </Select>

                <Select
                  value={subPlanId}
                  onChange={(e) => {
                    setSubPlanId(e.target.value)
                    setSubPage(1)
                  }}
                  className="h-8 w-40 text-xs"
                >
                  <option value="">全部套餐</option>
                  {plans.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.title || `套餐 #${p.id}`}
                    </option>
                  ))}
                </Select>
              </FilterToolbar>

              {loadingSubs && subs.length === 0 ? (
                <TableSkeleton rows={6} columns={7} />
              ) : subs.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="暂无用户订阅记录"
                  description="调整状态筛选或等待用户开通订阅套餐"
                />
              ) : (
                <div className="space-y-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>用户</TableHead>
                        <TableHead>套餐</TableHead>
                        <TableHead>额度消耗进度</TableHead>
                        <TableHead>分组升降级</TableHead>
                        <TableHead>来源 / 状态</TableHead>
                        <TableHead className="text-right">到期时间</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {subs.map((us) => (
                        <TableRow key={us.id}>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() =>
                                inspectUser(us.user_id, us.username || `用户 #${us.user_id}`)
                              }
                              className="inline-flex items-center gap-1 text-xs font-medium hover:text-primary transition-colors"
                            >
                              <User className="h-3 w-3 text-muted-foreground" />
                              <span>{us.username || `#${us.user_id}`}</span>
                              <span className="font-mono text-muted-foreground">#{us.user_id}</span>
                            </button>
                          </TableCell>
                          <TableCell className="text-xs font-medium">
                            {us.plan_title || `套餐 #${us.plan_id}`}
                          </TableCell>
                          <TableCell className="min-w-[180px]">
                            {us.amount_total > 0 ? (
                              <div className="space-y-1">
                                <div className="flex justify-between text-[11px] font-mono tabular-nums">
                                  <span>{formatQuotaUsd(us.amount_used)}</span>
                                  <span className="text-muted-foreground">
                                    / {formatQuotaUsd(us.amount_total)} ({us.usage_percent}%)
                                  </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                  <div
                                    className={cn(
                                      'h-full rounded-full',
                                      us.usage_percent >= 90 ? 'bg-amber-500' : 'bg-primary'
                                    )}
                                    style={{ width: `${Math.max(us.usage_percent, 2)}%` }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <Badge variant="outline" className="text-[10px]">
                                无限额度
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {us.upgrade_group ? (
                              <span>
                                {us.upgrade_group}
                                {(us.downgrade_group || us.prev_user_group) && (
                                  <span className="text-[11px]">
                                    {' '}
                                    → {us.downgrade_group || us.prev_user_group}
                                  </span>
                                )}
                              </span>
                            ) : (
                              '-'
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              {us.effective_status === 'active' ? (
                                <Badge variant="success">生效中</Badge>
                              ) : us.effective_status === 'expired' ? (
                                <Badge variant="secondary">已过期</Badge>
                              ) : (
                                <Badge variant="destructive">{us.effective_status}</Badge>
                              )}
                              <span className="text-[10px] font-mono text-muted-foreground">
                                {us.source}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                            {us.end_time > 0 ? formatTs(us.end_time) : '长期有效'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  <PaginationBar
                    page={subPage}
                    totalPages={subsPages}
                    total={subsTotal}
                    pageSize={subPageSize}
                    onPageChange={setSubPage}
                    onPageSizeChange={(s) => {
                      setSubPageSize(s)
                      setSubPage(1)
                    }}
                    loading={loadingSubs}
                  />
                </div>
              )}
            </TabsContent>

            {/* Tab 3: Subscription Plans Directory */}
            <TabsContent value="plans">
              {loadingTop && plans.length === 0 ? (
                <TableSkeleton rows={4} columns={7} />
              ) : plans.length === 0 ? (
                <EmptyState
                  icon={Layers}
                  title="尚未配置任何订阅套餐"
                  description="在 NewAPI 管理端创建订阅套餐后，此处将自动展示各套餐销量与生效人数"
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>套餐名称</TableHead>
                      <TableHead className="text-right">定价 / 周期</TableHead>
                      <TableHead className="text-right">包含额度 / 重置</TableHead>
                      <TableHead>分组策略</TableHead>
                      <TableHead className="text-right">当前生效人数</TableHead>
                      <TableHead className="text-right">累计成单 / 营收</TableHead>
                      <TableHead>状态</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plans.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>
                          <div className="font-medium text-xs text-foreground">
                            {p.title || `套餐 #${p.id}`}
                          </div>
                          {p.subtitle && (
                            <div className="text-[11px] text-muted-foreground truncate max-w-[220px]">
                              {p.subtitle}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          <span className="font-semibold">
                            {p.currency} {p.price_amount.toFixed(2)}
                          </span>
                          <span className="text-muted-foreground">
                            {' '}
                            / {p.duration_value}
                            {DURATION_LABELS[p.duration_unit] || p.duration_unit}
                          </span>
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          <div>
                            {p.total_amount > 0 ? formatQuotaUsd(p.total_amount) : '无限额度'}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {RESET_LABELS[p.quota_reset_period] || p.quota_reset_period}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {p.upgrade_group ? (
                            <span>
                              升 {p.upgrade_group}
                              {p.downgrade_group ? ` → 降 ${p.downgrade_group}` : ''}
                            </span>
                          ) : (
                            '-'
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-semibold tabular-nums">
                          {p.active_subscribers.toLocaleString('zh-CN')}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs tabular-nums">
                          <div>{p.paid_orders.toLocaleString('zh-CN')} 单</div>
                          <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                            {p.currency} {p.total_revenue.toFixed(2)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {p.enabled ? (
                              <Badge variant="success">上架</Badge>
                            ) : (
                              <Badge variant="secondary">下架</Badge>
                            )}
                            {p.allow_balance_pay && (
                              <Badge variant="outline" className="text-[10px]">
                                余额可购
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  )
}
