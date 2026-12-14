import { useCallback, useEffect, useState } from 'react'
import { Globe, Loader2, MapPin, RefreshCw, Key, User } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from './Toast'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Select } from './ui/select'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Skeleton } from './ui/skeleton'
import { EmptyState } from './ui/page-shell'
import { cn, isCloudflareIp } from '../lib/utils'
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
  models: { model: string; count: number }[]
  geo: GeoInfo | null
}

interface IPQuickPeekSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  ip: string
  onOpenUser?: (userId: number, username: string) => void
  onOpenToken?: (tokenId: number, tokenName: string) => void
}

function formatTs(ts: number): string {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function IPQuickPeekSheet({
  open,
  onOpenChange,
  ip,
  onOpenUser,
  onOpenToken,
}: IPQuickPeekSheetProps) {
  const { token } = useAuth()
  const { showToast } = useToast()
  const [windowKey, setWindowKey] = useState<'1h' | '6h' | '24h' | '3d' | '7d'>('24h')
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<IPLookupData | null>(null)

  const apiUrl = import.meta.env.VITE_API_URL || ''

  const fetchLookup = useCallback(async () => {
    const trimmed = ip.trim()
    if (!open || !trimmed || !token) return
    setLoading(true)
    try {
      const response = await fetch(
        `${apiUrl}/api/ip/lookup/${encodeURIComponent(trimmed)}?window=${windowKey}&include_geo=true`,
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        }
      )
      const res = await response.json()
      if (res.success) {
        setData(res.data)
      } else {
        showToast('error', res.message || 'IP 反查失败')
      }
    } catch {
      showToast('error', 'IP 反查请求失败')
    } finally {
      setLoading(false)
    }
  }, [apiUrl, ip, open, token, windowKey, showToast])

  useEffect(() => {
    void fetchLookup()
  }, [fetchLookup])

  useEffect(() => {
    if (!open) setData(null)
  }, [open])

  const geoLabel = data?.geo?.success
    ? [data.geo.country, data.geo.region, data.geo.city].filter(Boolean).join(' · ')
    : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="sm:max-w-[640px] w-full flex flex-col p-0 gap-0 overflow-hidden">
        <SheetHeader className="pr-10">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <SheetTitle className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-muted-foreground" />
              IP 快速画像
              <code className="font-mono text-sm px-2 py-0.5 rounded bg-muted border border-border">
                {ip}
              </code>
              {ip && isCloudflareIp(ip) && (
                <Badge variant="warning">Cloudflare 节点</Badge>
              )}
            </SheetTitle>
            <div className="flex items-center gap-1.5">
              <Select
                value={windowKey}
                onChange={(e) => setWindowKey(e.target.value as typeof windowKey)}
                className="h-8 w-28 text-xs"
              >
                <option value="1h">近 1 小时</option>
                <option value="6h">近 6 小时</option>
                <option value="24h">近 24 小时</option>
                <option value="3d">近 3 天</option>
                <option value="7d">近 7 天</option>
              </Select>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 px-0"
                onClick={() => void fetchLookup()}
                disabled={loading}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              </Button>
            </div>
          </div>
          <SheetDescription className="flex items-center gap-3 flex-wrap pt-1">
            {geoLabel ? (
              <span className="inline-flex items-center gap-1 text-xs">
                <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                {geoLabel}
                {data?.geo?.isp && <span className="text-muted-foreground">({data.geo.isp})</span>}
              </span>
            ) : (
              <span>反查窗口期内使用此 IP 的关联账号、令牌与模型分布</span>
            )}
          </SheetDescription>
        </SheetHeader>

        <SheetBody>
          {loading && !data ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
              <Skeleton className="h-48" />
            </div>
          ) : !data ? (
            <EmptyState title="暂无 IP 数据" description="未能获取到该 IP 的调用画像" />
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-xs text-muted-foreground">总请求次数</div>
                  <div className="text-xl font-semibold tabular-nums mt-1">
                    {(data.total_requests || 0).toLocaleString('zh-CN')}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-xs text-muted-foreground">关联用户数</div>
                  <div
                    className={cn(
                      'text-xl font-semibold tabular-nums mt-1',
                      data.unique_users > 1 && 'text-amber-600 dark:text-amber-400'
                    )}
                  >
                    {data.unique_users || 0}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-3">
                  <div className="text-xs text-muted-foreground">关联令牌数</div>
                  <div className="text-xl font-semibold tabular-nums mt-1">
                    {data.unique_tokens || 0}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
                  <span>关联用户与令牌明细（{(data.items || []).length}）</span>
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </div>
                {!data.items || data.items.length === 0 ? (
                  <EmptyState
                    icon={Globe}
                    title="窗口期内无调用记录"
                    description="可尝试切换为近 3 天或近 7 天窗口"
                  />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>用户</TableHead>
                        <TableHead>令牌</TableHead>
                        <TableHead className="text-right">请求数</TableHead>
                        <TableHead className="text-right">最后活跃</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.items.map((item, idx) => (
                        <TableRow key={`${item.user_id}-${item.token_id}-${idx}`}>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenUser?.(
                                  item.user_id,
                                  item.username || `用户 #${item.user_id}`
                                )
                              }
                              className="inline-flex items-center gap-1.5 font-medium text-foreground hover:text-primary transition-colors"
                            >
                              <User className="w-3.5 h-3.5 text-muted-foreground" />
                              <span>{item.username || `#${item.user_id}`}</span>
                              <span className="text-xs text-muted-foreground font-mono">
                                #{item.user_id}
                              </span>
                            </button>
                          </TableCell>
                          <TableCell>
                            {item.token_id > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenToken?.(
                                    item.token_id,
                                    item.token_name || `#${item.token_id}`
                                  )
                                }
                                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                              >
                                <Key className="w-3 h-3" />
                                <span className="truncate max-w-[140px]">
                                  {item.token_name || `#${item.token_id}`}
                                </span>
                              </button>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {item.request_count.toLocaleString('zh-CN')}
                          </TableCell>
                          <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                            {formatTs(item.last_seen)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              {data.models && data.models.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">
                    调用模型分布（{data.models.length}）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {data.models.slice(0, 12).map((m) => (
                      <Badge key={m.model} variant="secondary" className="font-mono text-xs gap-1.5">
                        <ModelName model={m.model} iconClassName="h-3.5 w-3.5" />
                        <span className="text-muted-foreground tabular-nums">
                          {m.count.toLocaleString('zh-CN')}
                        </span>
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  )
}
