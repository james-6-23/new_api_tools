import { useState, useCallback, useRef } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import {
  Search,
  Loader2,
  Key,
  MapPin,
  Globe,
  Building,
  Server,
  ChevronDown,
  ChevronUp,
  Cpu,
  ArrowUpRight,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Badge } from './ui/badge'
import { EmptyState } from './ui/page-shell'
import { TableSkeleton } from './ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'
import { UserAnalysisDialog } from './UserAnalysisDialog'
import { cn } from '../lib/utils'
import { ModelName } from './modelIcons'

interface IPLookupItem {
  user_id: number
  username: string
  token_id: number
  token_name: string
  request_count: number
  first_seen: number
  last_seen: number
}

interface ModelUsage {
  model: string
  count: number
}

interface GeoInfo {
  ip: string
  country: string
  country_code: string
  region: string
  city: string
  isp: string
  org: string
  asn: string
  success: boolean
}

interface IPLookupData {
  ip: string
  window: string
  total_requests: number
  unique_users: number
  unique_tokens: number
  items: IPLookupItem[]
  models: ModelUsage[]
  geo: GeoInfo | null
}

type TimeWindow = '1h' | '6h' | '12h' | '24h' | '3d' | '7d'

const TIME_WINDOWS: { value: TimeWindow; label: string; shortLabel: string }[] = [
  { value: '1h', label: '1小时', shortLabel: '1h' },
  { value: '6h', label: '6小时', shortLabel: '6h' },
  { value: '12h', label: '12小时', shortLabel: '12h' },
  { value: '24h', label: '24小时', shortLabel: '24h' },
  { value: '3d', label: '3天', shortLabel: '3天' },
  { value: '7d', label: '7天', shortLabel: '7天' },
]

function formatTimestamp(ts: number): string {
  if (!ts) return '-'
  const d = new Date(ts * 1000)
  const now = new Date()
  const isToday = d.toDateString() === now.toDateString()
  if (isToday) {
    return d.toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  }
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function IPLookup() {
  const { token } = useAuth()
  const { inspectToken, inspectIP } = useInspector()
  const { showToast } = useToast()

  const [ip, setIp] = useState('')
  const [windowVal, setWindowVal] = useState<TimeWindow>('24h')
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<IPLookupData | null>(null)
  const [searched, setSearched] = useState(false)
  const [showModels, setShowModels] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // 用户分析抽屉状态（保留上下文 IP 透传）
  const [analysisDialogOpen, setAnalysisDialogOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState<{ id: number; username: string } | null>(null)

  const apiUrl = import.meta.env.VITE_API_URL || ''

  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const handleSearch = useCallback(async () => {
    const trimmed = ip.trim()
    if (!trimmed) {
      showToast('info', '请输入 IP 地址')
      inputRef.current?.focus()
      return
    }

    setLoading(true)
    setSearched(true)
    try {
      const response = await fetch(
        `${apiUrl}/api/ip/lookup/${encodeURIComponent(trimmed)}?window=${windowVal}&include_geo=true`,
        { headers: getAuthHeaders() }
      )
      const result = await response.json()
      if (result.success) {
        setData(result.data)
        if (result.data.items.length === 0) {
          showToast(
            'info',
            `在过去 ${TIME_WINDOWS.find((w) => w.value === windowVal)?.label} 内未找到使用该 IP 的记录`
          )
        }
      } else {
        showToast('error', result.message || '查询失败')
        setData(null)
      }
    } catch (error) {
      console.error('IP lookup failed:', error)
      showToast('error', 'IP 反查请求失败')
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [ip, windowVal, apiUrl, getAuthHeaders, showToast])

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        void handleSearch()
      }
    },
    [handleSearch]
  )

  const openUserAnalysis = (userId: number, username: string) => {
    setSelectedUser({ id: userId, username })
    setAnalysisDialogOpen(true)
  }

  // 按用户聚合数据
  const userGroups = data
    ? Object.values(
        data.items.reduce(
          (acc, item) => {
            const key = item.user_id
            if (!acc[key]) {
              acc[key] = {
                user_id: item.user_id,
                username: item.username,
                total_requests: 0,
                tokens: [],
                first_seen: item.first_seen,
                last_seen: item.last_seen,
              }
            }
            acc[key].total_requests += item.request_count
            acc[key].tokens.push(item)
            if (item.first_seen < acc[key].first_seen) acc[key].first_seen = item.first_seen
            if (item.last_seen > acc[key].last_seen) acc[key].last_seen = item.last_seen
            return acc
          },
          {} as Record<
            number,
            {
              user_id: number
              username: string
              total_requests: number
              tokens: IPLookupItem[]
              first_seen: number
              last_seen: number
            }
          >
        )
      ).sort((a, b) => b.total_requests - a.total_requests)
    : []

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <Search className="w-4 h-4 text-muted-foreground" />
                单 IP 逆向溯源反查
              </CardTitle>
              <CardDescription className="mt-1">
                输入 IPv4 或 IPv6 地址，检索指定时间窗口内共用该出口的所有用户、令牌与模型分布
              </CardDescription>
            </div>
            {searched && data?.ip && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => inspectIP(data.ip)}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground self-start sm:self-auto"
              >
                抽屉速览 {data.ip}
                <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-0">
          {/* ── Search Toolbar ── */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 rounded-lg border border-border bg-muted/25 p-2.5">
            <div className="flex-1 relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                ref={inputRef}
                type="text"
                placeholder="输入 IP 地址，例如 192.168.1.1 或 2001:db8::1"
                value={ip}
                onChange={(e) => setIp(e.target.value)}
                onKeyDown={handleKeyDown}
                className="h-8 pl-8 pr-8 font-mono text-xs bg-card"
              />
              {loading && (
                <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-muted-foreground" />
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-between md:justify-end">
              <div className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5 h-8">
                {TIME_WINDOWS.map(({ value: w, shortLabel }) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWindowVal(w)}
                    className={cn(
                      'px-2 h-7 text-xs font-medium rounded transition-colors',
                      windowVal === w
                        ? 'bg-card text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {shortLabel}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => void handleSearch()}
                disabled={loading}
                className="h-8 px-3.5 text-xs gap-1.5"
              >
                <Search className="h-3.5 w-3.5" />
                反查
              </Button>
            </div>
          </div>

          {/* ── Loading Skeleton ── */}
          {loading && !data && <TableSkeleton rows={4} columns={5} />}

          {/* ── Results ── */}
          {searched && data && (
            <div className="space-y-3.5">
              {/* Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border rounded-lg border border-border bg-background/40 overflow-hidden">
                {[
                  {
                    label: '窗口总请求',
                    value: data.total_requests.toLocaleString('zh-CN'),
                  },
                  {
                    label: '关联用户数',
                    value: data.unique_users.toLocaleString('zh-CN'),
                    warn: data.unique_users > 1,
                  },
                  {
                    label: '关联令牌数',
                    value: data.unique_tokens.toLocaleString('zh-CN'),
                  },
                  {
                    label: '时间窗口',
                    value: TIME_WINDOWS.find((w) => w.value === data.window)?.label || data.window,
                  },
                ].map((stat) => (
                  <div key={stat.label} className="px-3.5 py-2.5">
                    <div className="text-[11px] text-muted-foreground">{stat.label}</div>
                    <div
                      className={cn(
                        'mt-0.5 text-base font-semibold tracking-tight tabular-nums',
                        stat.warn ? 'text-amber-600 dark:text-amber-400' : 'text-foreground'
                      )}
                    >
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* GeoIP Metadata Strip */}
              {data.geo && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3.5 py-2 rounded-lg border border-border/80 bg-muted/30 text-xs">
                  <span className="font-mono font-medium text-foreground">{data.ip}</span>
                  {data.geo.success ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-foreground">
                        <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                        {data.geo.country || '未知国家'}
                        {data.geo.country_code && (
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-mono">
                            {data.geo.country_code}
                          </Badge>
                        )}
                      </span>
                      {data.geo.region && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <MapPin className="h-3.5 w-3.5" />
                          {data.geo.region}
                          {data.geo.city && data.geo.city !== data.geo.region && ` · ${data.geo.city}`}
                        </span>
                      )}
                      {data.geo.isp && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Building className="h-3.5 w-3.5" />
                          {data.geo.isp}
                        </span>
                      )}
                      {data.geo.asn && (
                        <span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
                          <Server className="h-3.5 w-3.5" />
                          {data.geo.asn}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                      <Globe className="h-3.5 w-3.5" />
                      GeoIP 未解析（内网或未知地址段）
                    </span>
                  )}
                </div>
              )}

              {/* Model Usage Breakdown (Collapsible) */}
              {data.models && data.models.length > 0 && (
                <div className="rounded-lg border border-border bg-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowModels((v) => !v)}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-medium hover:bg-muted/40 transition-colors"
                  >
                    <span className="flex items-center gap-2 text-foreground">
                      <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                      模型调用分布
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 tabular-nums">
                        {data.models.length}
                      </Badge>
                    </span>
                    {showModels ? (
                      <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                    )}
                  </button>
                  {showModels && (
                    <div className="px-3.5 pb-3 pt-1 border-t border-border/60 flex flex-wrap gap-1.5">
                      {data.models.map((m) => (
                        <Badge
                          key={m.model}
                          variant="outline"
                          className="text-xs font-mono font-normal gap-1.5"
                        >
                          <ModelName model={m.model} iconClassName="h-3.5 w-3.5" />
                          <span className="text-muted-foreground tabular-nums">
                            {m.count.toLocaleString('zh-CN')}
                          </span>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Grouped User & Token Table */}
              {userGroups.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>关联用户</TableHead>
                      <TableHead>API 令牌</TableHead>
                      <TableHead className="text-right">请求数</TableHead>
                      <TableHead className="text-right">首次出现</TableHead>
                      <TableHead className="text-right">最后出现</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {userGroups.map((group) =>
                      group.tokens.map((item, idx) => (
                        <TableRow
                          key={`${item.user_id}-${item.token_id}-${idx}`}
                          className={cn(idx > 0 && 'border-t border-dashed border-border/60')}
                        >
                          {idx === 0 ? (
                            <TableCell className="align-top" rowSpan={group.tokens.length}>
                              <button
                                type="button"
                                onClick={() => openUserAnalysis(group.user_id, group.username)}
                                className="group inline-flex items-center gap-2 rounded-md border border-border bg-muted/40 hover:bg-accent hover:border-foreground/25 px-2.5 py-1.5 text-left transition-colors"
                                title="在右侧抽屉打开用户风控画像"
                              >
                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-card border border-border text-[10px] font-mono font-semibold text-foreground">
                                  {group.username ? group.username[0]?.toUpperCase() : '#'}
                                </span>
                                <span className="flex flex-col leading-tight min-w-0">
                                  <span className="font-medium text-xs text-foreground group-hover:text-primary transition-colors truncate max-w-[160px]">
                                    {group.username || `用户 #${group.user_id}`}
                                  </span>
                                  <span className="text-[10px] font-mono text-muted-foreground tabular-nums">
                                    #{group.user_id}
                                    {group.tokens.length > 1 && (
                                      <span className="ml-1.5">
                                        合计 {group.total_requests.toLocaleString('zh-CN')} 次
                                      </span>
                                    )}
                                  </span>
                                </span>
                              </button>
                            </TableCell>
                          ) : null}
                          <TableCell>
                            {item.token_id > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  inspectToken(
                                    item.token_id,
                                    item.token_name || `#${item.token_id}`
                                  )
                                }
                                className="group inline-flex items-center gap-1.5 text-xs font-mono text-foreground hover:text-primary transition-colors"
                                title="在右侧抽屉查看令牌详情"
                              >
                                <Key className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary shrink-0" />
                                <span className="truncate max-w-[200px]">
                                  {item.token_name || `#${item.token_id}`}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  #{item.token_id}
                                </span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                                <Key className="h-3.5 w-3.5 shrink-0" />
                                <span>{item.token_name || '未知令牌'}</span>
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-medium text-xs">
                            {item.request_count.toLocaleString('zh-CN')}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground text-xs">
                            {formatTimestamp(item.first_seen)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground text-xs">
                            {formatTimestamp(item.last_seen)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              ) : !loading ? (
                <EmptyState
                  icon={Search}
                  title="未找到使用该 IP 的调用记录"
                  description="可尝试切换更长的时间窗口（如 3天 / 7天），或核对 IP 地址格式"
                  className="py-8"
                />
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      {/* User Analysis Right-Side Sheet */}
      {selectedUser && (
        <UserAnalysisDialog
          open={analysisDialogOpen}
          onOpenChange={setAnalysisDialogOpen}
          userId={selectedUser.id}
          username={selectedUser.username}
          source="ip_lookup"
          contextData={{ ip: ip.trim() }}
        />
      )}
    </>
  )
}
