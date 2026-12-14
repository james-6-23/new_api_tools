import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Cpu,
  Gauge,
  RefreshCw,
  Server,
  Zap,
  Clock,
  CheckCircle2,
  HardDrive,
  Activity,
  Search,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from './Toast'
import { StatCard } from './StatCard'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { PageHeader, FilterToolbar, EmptyState } from './ui/page-shell'
import { ThemedEChart, ChartThemeTokens } from './ui/echart-box'
import { cn } from '../lib/utils'
import { ModelName } from './modelIcons'

type WindowKey = '1h' | '6h' | '24h' | '3d' | '7d'

interface NodeInstance {
  node_name: string
  status: 'online' | 'stale'
  started_at: number
  last_seen_at: number
  heartbeat_age_sec: number
  is_master: boolean
  version: string
  hostname: string
  os_arch: string
  cpu_percent: number | null
  memory_percent: number | null
  storage_percent: number | null
  storage_used_bytes: number | null
  storage_total_bytes: number | null
  resources_sampled: boolean
}

interface InstancesResp {
  supported: boolean
  total_nodes: number
  online_nodes: number
  items: NodeInstance[]
}

interface PerfModelItem {
  model_name: string
  request_count: number
  success_count: number
  success_rate: number
  avg_latency_ms: number
  avg_ttft_ms: number
  ttft_samples: number
  output_tokens: number
  output_tps: number
}

interface PerfSummaryResp {
  supported: boolean
  window: string
  overview?: {
    total_requests: number
    overall_success_rate: number
    overall_avg_ttft_ms: number
    overall_avg_latency: number
    overall_output_tps: number
    total_output_tokens: number
    active_models: number
  }
  models: PerfModelItem[]
  groups: string[]
}

interface PerfTrendPoint {
  timestamp: number
  request_count: number
  success_rate: number
  avg_ttft_ms: number
  avg_latency_ms: number
  output_tps: number
}

function formatBytes(n: number | null): string {
  if (!n || n <= 0) return '-'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ${units[i]}`
}

function formatBytesPair(used: number | null, total: number | null): string | undefined {
  if (!total || total <= 0) return undefined
  const t = formatBytes(total)
  const u = formatBytes(used)
  const tUnit = t.split(' ')[1]
  const [uNum, uUnit] = u.split(' ')
  return uUnit === tUnit ? `${uNum} / ${t}` : `${u} / ${t}`
}

function usageTone(pct: number | null): string {
  if (pct === null) return 'bg-muted-foreground/30'
  if (pct >= 90) return 'bg-rose-500'
  if (pct >= 75) return 'bg-amber-500'
  return 'bg-emerald-500'
}

function UsageMetric({
  icon: Icon,
  label,
  pct,
  sub,
  unsampled,
}: {
  icon: typeof Cpu
  label: string
  pct: number | null
  sub?: string
  unsampled?: boolean
}) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] text-muted-foreground flex items-center gap-1">
        <Icon className="h-3 w-3" /> {label}
      </div>
      <div
        className={cn(
          'font-mono font-semibold tabular-nums mt-0.5',
          unsampled && 'text-muted-foreground font-normal text-[11px]'
        )}
      >
        {unsampled ? '未采集' : pct !== null ? `${pct}%` : '-'}
      </div>
      <div className="mt-1 h-1 rounded-full bg-muted overflow-hidden">
        <div
          className={cn('h-full rounded-full transition-all', usageTone(pct))}
          style={{ width: `${Math.min(100, Math.max(0, pct ?? 0))}%` }}
        />
      </div>
      {sub && <div className="text-[10px] text-muted-foreground mt-1 truncate font-mono">{sub}</div>}
    </div>
  )
}

function formatDurationSince(startedAt: number): string {
  if (!startedAt) return '-'
  const sec = Math.max(0, Math.floor(Date.now() / 1000) - startedAt)
  const days = Math.floor(sec / 86400)
  const hours = Math.floor((sec % 86400) / 3600)
  const mins = Math.floor((sec % 3600) / 60)
  if (days > 0) return `${days}天 ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${mins}m`
}

export function PerfObservability() {
  const { token } = useAuth()
  const { showToast } = useToast()

  const [windowKey, setWindowKey] = useState<WindowKey>('24h')
  const [groupFilter, setGroupFilter] = useState('')
  const [selectedModel, setSelectedModel] = useState('')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<'requests' | 'ttft' | 'tps' | 'latency'>('requests')

  const [instances, setInstances] = useState<InstancesResp | null>(null)
  const [perfSummary, setPerfSummary] = useState<PerfSummaryResp | null>(null)
  const [trendPoints, setTrendPoints] = useState<PerfTrendPoint[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchAll = useCallback(
    async (isRefresh = false) => {
      if (!token) return
      if (isRefresh) setRefreshing(true)
      else setLoading(true)

      try {
        const groupParam = groupFilter ? `&group=${encodeURIComponent(groupFilter)}` : ''
        const modelParam = selectedModel ? `&model=${encodeURIComponent(selectedModel)}` : ''
        const [instRes, perfRes, trendRes] = await Promise.all([
          fetch(`${apiUrl}/api/observability/instances`, { headers }).then((r) => r.json()),
          fetch(`${apiUrl}/api/observability/perf-metrics?window=${windowKey}${groupParam}`, {
            headers,
          }).then((r) => r.json()),
          fetch(
            `${apiUrl}/api/observability/perf-metrics/trend?window=${windowKey}${modelParam}`,
            { headers }
          ).then((r) => r.json()),
        ])

        if (instRes.success) setInstances(instRes.data)
        if (perfRes.success) setPerfSummary(perfRes.data)
        if (trendRes.success) setTrendPoints(trendRes.data?.points || [])
        if (isRefresh) showToast('success', '性能与节点指标已刷新')
      } catch {
        showToast('error', '加载性能与节点指标失败')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [apiUrl, groupFilter, headers, selectedModel, showToast, token, windowKey]
  )

  useEffect(() => {
    void fetchAll(false)
  }, [fetchAll])

  const filteredModels = useMemo(() => {
    const list = perfSummary?.models || []
    const q = search.trim().toLowerCase()
    const filtered = q ? list.filter((m) => m.model_name.toLowerCase().includes(q)) : [...list]

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'ttft':
          return (b.avg_ttft_ms || 0) - (a.avg_ttft_ms || 0)
        case 'tps':
          return (b.output_tps || 0) - (a.output_tps || 0)
        case 'latency':
          return (b.avg_latency_ms || 0) - (a.avg_latency_ms || 0)
        default:
          return (b.request_count || 0) - (a.request_count || 0)
      }
    })
    return filtered
  }, [perfSummary?.models, search, sortBy])

  const buildTrendOption = useCallback(
    (t: ChartThemeTokens) => {
      const isHourly = windowKey === '1h' || windowKey === '6h' || windowKey === '24h'
      const labels = trendPoints.map((p) => {
        const dt = new Date(p.timestamp * 1000)
        return isHourly
          ? dt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
          : dt.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' })
      })

      return {
        animationDuration: 300,
        grid: { top: 34, right: 52, bottom: 26, left: 52 },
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
          data: labels,
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: t.axisText, fontSize: 11, hideOverlap: true },
        },
        yAxis: [
          {
            type: 'value',
            name: 'TTFT (ms)',
            nameTextStyle: { color: t.axisText, fontSize: 10 },
            splitNumber: 4,
            splitLine: { lineStyle: { color: t.splitLine } },
            axisLabel: { color: t.axisText, fontSize: 11 },
          },
          {
            type: 'value',
            name: 'TPS (tok/s)',
            nameTextStyle: { color: t.axisText, fontSize: 10 },
            splitNumber: 4,
            splitLine: { show: false },
            axisLabel: { color: t.axisText, fontSize: 11 },
          },
        ],
        series: [
          {
            name: '首字延迟 TTFT (ms)',
            type: 'bar',
            yAxisIndex: 0,
            barMaxWidth: 18,
            itemStyle: { color: t.primary, borderRadius: [3, 3, 0, 0] },
            data: trendPoints.map((p) => p.avg_ttft_ms),
          },
          {
            name: '生成速率 TPS (tok/s)',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.3,
            symbol: 'circle',
            symbolSize: 5,
            lineStyle: { width: 2, color: t.emerald },
            itemStyle: { color: t.emerald },
            data: trendPoints.map((p) => p.output_tps),
          },
        ],
      }
    },
    [trendPoints, windowKey]
  )

  const ov = perfSummary?.overview

  return (
    <div className="space-y-6">
      <PageHeader
        title="性能与节点监控"
        description="基于 NewAPI v1.0 perf_metrics 与 system_instances 实时监测首字延迟 TTFT、生成吞吐 TPS 与集群心跳"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {(['1h', '6h', '24h', '3d', '7d'] as WindowKey[]).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindowKey(w)}
                  className={cn(
                    'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                    windowKey === w
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {w === '3d' ? '3天' : w === '7d' ? '7天' : w}
                </button>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => void fetchAll(true)}
              disabled={refreshing}
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
              刷新
            </Button>
          </div>
        }
      />

      {/* ── Section 1: Multi-Node Cluster Heartbeat (system_instances) ── */}
      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Server className="h-4 w-4 text-muted-foreground" />
              NewAPI 运行节点状态
            </CardTitle>
            <CardDescription className="mt-1">
              来自 system_instances 心跳注册表（超过 90 秒未上报标记为失联）
            </CardDescription>
          </div>
          {instances?.supported && (
            <Badge variant={instances.online_nodes > 0 ? 'success' : 'secondary'}>
              {instances.online_nodes} / {instances.total_nodes} 在线
            </Badge>
          )}
        </CardHeader>
        <CardContent className="pt-0">
          {loading && !instances ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </div>
          ) : !instances?.supported ? (
            <EmptyState
              icon={Server}
              title="当前数据库未检测到 system_instances 表"
              description="升级至 NewAPI v1.0+ 后即可自动展示多节点实例心跳与主机资源指标"
              className="py-8"
            />
          ) : instances.items.length === 0 ? (
            <EmptyState
              icon={Server}
              title="暂无已注册节点"
              description="NewAPI 节点启动上报心跳后将在此处显示"
              className="py-8"
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {instances.items.map((node) => {
                const online = node.status === 'online'
                return (
                  <div
                    key={node.node_name}
                    className="rounded-lg border border-border bg-background/50 p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'h-2 w-2 rounded-full shrink-0',
                              online ? 'bg-emerald-500' : 'bg-amber-500'
                            )}
                          />
                          <span className="font-mono text-sm font-semibold truncate">
                            {node.node_name}
                          </span>
                          {node.is_master && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              MASTER
                            </Badge>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5 flex-wrap font-mono">
                          {[node.version, node.os_arch, node.hostname !== node.node_name ? node.hostname : '']
                            .filter(Boolean)
                            .join(' · ') || '—'}
                          <span>· 已运行 {formatDurationSince(node.started_at)}</span>
                        </div>
                      </div>
                      <Badge variant={online ? 'success' : 'warning'} className="text-[10px] shrink-0">
                        {online ? `${node.heartbeat_age_sec}s 前心跳` : '心跳超时'}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-3 gap-3 pt-2.5 border-t border-border/60 text-xs">
                      <UsageMetric
                        icon={Cpu}
                        label="CPU"
                        pct={node.cpu_percent}
                        unsampled={!node.resources_sampled}
                      />
                      <UsageMetric
                        icon={Activity}
                        label="内存"
                        pct={node.memory_percent}
                        unsampled={!node.resources_sampled}
                      />
                      <UsageMetric
                        icon={HardDrive}
                        label="磁盘"
                        pct={node.storage_percent}
                        sub={formatBytesPair(node.storage_used_bytes, node.storage_total_bytes)}
                      />
                    </div>
                    {!node.resources_sampled && (
                      <div className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-400 bg-amber-500/10 rounded-md px-2.5 py-1.5">
                        该节点上报的 CPU / 内存为 0，NewAPI 未在采集主机资源。请在 NewAPI「系统设置 → 运维 → 性能设置」中打开「启用性能监控」，下一次心跳（约 30 秒）后即可显示。
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Section 2: perf_metrics KPIs ── */}
      {loading && !perfSummary ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            title="平均首字延迟 (TTFT)"
            value={`${ov?.overall_avg_ttft_ms || 0} ms`}
            subValue={`窗口总采样 ${(ov?.total_requests || 0).toLocaleString('zh-CN')} 次`}
            icon={Zap}
            color={(ov?.overall_avg_ttft_ms || 0) > 2500 ? 'amber' : 'emerald'}
          />
          <StatCard
            title="平均生成吞吐 (TPS)"
            value={`${ov?.overall_output_tps || 0} tok/s`}
            subValue={`累计输出 ${(ov?.total_output_tokens || 0).toLocaleString('zh-CN')} tokens`}
            icon={Gauge}
          />
          <StatCard
            title="平均端到端耗时"
            value={`${ov?.overall_avg_latency || 0} ms`}
            subValue={`${ov?.active_models || 0} 个活跃模型`}
            icon={Clock}
          />
          <StatCard
            title="采样调用成功率"
            value={`${ov?.overall_success_rate ?? 0}%`}
            subValue="基于 perf_metrics 分桶聚合"
            icon={CheckCircle2}
            color={
              ov && ov.total_requests > 0 && ov.overall_success_rate < 95 ? 'amber' : 'emerald'
            }
          />
        </div>
      )}

      {/* ── Section 3: TTFT & TPS Dual-Axis EChart ── */}
      <Card>
        <CardHeader className="pb-2 flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0">
          <div>
            <CardTitle className="text-sm font-semibold">
              首字延迟 (TTFT) 与生成速率 (TPS) 时序曲线
            </CardTitle>
            <CardDescription className="mt-1">
              {selectedModel ? (
                <span className="inline-flex items-center gap-1">
                  模型：<ModelName model={selectedModel} className="font-mono" iconClassName="h-3.5 w-3.5" />
                </span>
              ) : (
                '全平台活跃模型加权均值'
              )}
              <span className="block text-[11px] mt-0.5 text-muted-foreground/80">
                NewAPI 按整点小时分桶、桶结束后才落库，当前小时的数据会在下一个整点后出现
              </span>
            </CardDescription>
          </div>
          {perfSummary?.models && perfSummary.models.length > 0 && (
            <Select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="h-8 w-52 text-xs"
            >
              <option value="">全部模型（全局均值）</option>
              {perfSummary.models.map((m) => (
                <option key={m.model_name} value={m.model_name}>
                  {m.model_name}
                </option>
              ))}
            </Select>
          )}
        </CardHeader>
        <CardContent className="pt-2">
          {loading && trendPoints.length === 0 ? (
            <Skeleton className="h-64 w-full" />
          ) : !perfSummary?.supported ? (
            <EmptyState
              icon={Gauge}
              title="当前数据库未检测到 perf_metrics 表"
              description="升级至 NewAPI v1.0+ 后即可采集流式 TTFT 与输出 TPS 性能曲线"
              className="h-60 border-none bg-muted/20"
            />
          ) : trendPoints.length === 0 ? (
            <EmptyState
              icon={Gauge}
              title="当前时间窗口内暂无性能采样桶"
              description="模型产生 Relay 调用后，NewAPI 将自动写入 perf_metrics 性能指标"
              className="h-60 border-none bg-muted/20"
            />
          ) : (
            <ThemedEChart buildOption={buildTrendOption} height={265} />
          )}
        </CardContent>
      </Card>

      {/* ── Section 4: Per-Model Performance Breakdown Table ── */}
      <div className="space-y-3">
        <FilterToolbar>
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索模型名称..."
              className="h-8 pl-8 text-xs"
            />
          </div>

          {perfSummary?.groups && perfSummary.groups.length > 0 && (
            <Select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="h-8 w-36 text-xs"
            >
              <option value="">全部分组</option>
              {perfSummary.groups.map((g) => (
                <option key={g} value={g}>
                  分组: {g}
                </option>
              ))}
            </Select>
          )}

          <Select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-8 w-40 text-xs"
          >
            <option value="requests">按调用量排序</option>
            <option value="tps">按生成速率 TPS 排序</option>
            <option value="ttft">按首字延迟 TTFT 排序</option>
            <option value="latency">按平均总耗时排序</option>
          </Select>
        </FilterToolbar>

        {loading && !perfSummary ? (
          <TableSkeleton rows={6} columns={6} />
        ) : filteredModels.length === 0 ? (
          <EmptyState
            icon={Gauge}
            title="暂无匹配的模型性能记录"
            description="调整筛选分组、时间窗口或等待新请求采样写入"
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>模型名称</TableHead>
                <TableHead className="text-right">请求次数</TableHead>
                <TableHead className="text-right">成功率</TableHead>
                <TableHead className="text-right">首字延迟 (TTFT)</TableHead>
                <TableHead className="text-right">生成速率 (TPS)</TableHead>
                <TableHead className="text-right">平均总耗时</TableHead>
                <TableHead className="text-right">累计输出 Token</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredModels.map((m) => (
                <TableRow
                  key={m.model_name}
                  onClick={() =>
                    setSelectedModel((prev) => (prev === m.model_name ? '' : m.model_name))
                  }
                  className={cn(
                    'cursor-pointer',
                    selectedModel === m.model_name && 'bg-accent/70'
                  )}
                >
                  <TableCell className="font-mono text-xs font-medium max-w-[280px]">
                    <ModelName model={m.model_name} />
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {m.request_count.toLocaleString('zh-CN')}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    <Badge
                      variant={
                        m.success_rate >= 98
                          ? 'success'
                          : m.success_rate >= 90
                            ? 'warning'
                            : 'destructive'
                      }
                    >
                      {m.success_rate.toFixed(1)}%
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {m.avg_ttft_ms > 0 ? (
                      <span
                        className={cn(
                          m.avg_ttft_ms > 3000
                            ? 'text-amber-600 dark:text-amber-400 font-medium'
                            : 'text-foreground'
                        )}
                      >
                        {m.avg_ttft_ms} ms
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    {m.output_tps > 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {m.output_tps.toFixed(1)} tok/s
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {m.avg_latency_ms} ms
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {m.output_tokens.toLocaleString('zh-CN')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  )
}
