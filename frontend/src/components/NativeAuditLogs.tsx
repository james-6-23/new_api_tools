import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  FileText,
  RefreshCw,
  Search,
  User,
  Globe,
  CheckCircle2,
  XCircle,
  Eye,
  RotateCcw,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetHeader, SheetTitle } from './ui/sheet'
import { TableSkeleton } from './ui/skeleton'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { cn } from '../lib/utils'

interface NativeAuditLogItem {
  id: number
  event_id: string
  user_id: number
  username: string
  actor_role: number
  created_at: number
  category: string
  action: string
  token_ref: string
  auth_method: string
  ip: string
  user_agent: string
  method: string
  route: string
  status: number
  success: boolean | number | string
  request_id: string
  content: string
}

function isSuccessVal(v: boolean | number | string): boolean {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  const s = String(v).toLowerCase()
  return s === 'true' || s === '1' || s === 't'
}

function formatTs(ts: number): string {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function roleLabel(role: number): string {
  if (role >= 100) return 'Root'
  if (role >= 10) return 'Admin'
  return 'User'
}

export function NativeAuditLogs() {
  const { token } = useAuth()
  const { inspectUser, inspectIP } = useInspector()
  const { showToast } = useToast()

  const [supported, setSupported] = useState(true)
  const [items, setItems] = useState<NativeAuditLogItem[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)

  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [category, setCategory] = useState('')
  const [resultFilter, setResultFilter] = useState('')

  const [loading, setLoading] = useState(true)
  const [selectedLog, setSelectedLog] = useState<NativeAuditLogItem | null>(null)

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const headers = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchLogs = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
      })
      if (appliedSearch) params.set('search', appliedSearch)
      if (category) params.set('category', category)
      if (resultFilter) params.set('result', resultFilter)

      const response = await fetch(`${apiUrl}/api/audit-logs?${params.toString()}`, {
        headers,
      })
      const res = await response.json()
      if (res.success && res.data) {
        setSupported(res.data.supported !== false)
        setItems(res.data.items || [])
        setCategories(res.data.categories || [])
        setTotal(Number(res.data.total || 0))
        setTotalPages(Number(res.data.total_pages || 1))
      } else {
        showToast('error', res.message || '加载操作审计日志失败')
      }
    } catch {
      showToast('error', '请求操作审计日志失败')
    } finally {
      setLoading(false)
    }
  }, [apiUrl, appliedSearch, category, headers, page, pageSize, resultFilter, showToast, token])

  useEffect(() => {
    void fetchLogs()
  }, [fetchLogs])

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setPage(1)
    setAppliedSearch(searchInput.trim())
  }

  const handleReset = () => {
    setSearchInput('')
    setAppliedSearch('')
    setCategory('')
    setResultFilter('')
    setPage(1)
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="原生操作审计日志"
        description="审计 NewAPI v1.0 audit_logs 表记录的管理员登录、渠道变更、令牌配置与高危系统操作"
        badge={
          supported ? (
            <Badge variant="secondary" className="font-mono text-xs tabular-nums">
              {total.toLocaleString('zh-CN')} 条记录
            </Badge>
          ) : undefined
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() => void fetchLogs()}
            disabled={loading}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            刷新
          </Button>
        }
      />

      {!supported ? (
        <EmptyState
          icon={FileText}
          title="当前数据库未检测到 audit_logs 表"
          description="升级至 NewAPI v1.0+ 后即可自动采集并检索后台登录与管理配置审计事件"
        />
      ) : (
        <>
          <FilterToolbar>
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 min-w-[220px] max-w-sm">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="搜索操作人、动作、路由、IP 或详情..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Button type="submit" variant="secondary" size="sm" className="h-8 text-xs">
                查询
              </Button>
            </form>

            <Select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(1)
              }}
              className="h-8 w-36 text-xs"
            >
              <option value="">全部分类</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>

            <Select
              value={resultFilter}
              onChange={(e) => {
                setResultFilter(e.target.value)
                setPage(1)
              }}
              className="h-8 w-32 text-xs"
            >
              <option value="">全部结果</option>
              <option value="success">执行成功</option>
              <option value="failed">执行失败</option>
            </Select>

            {(appliedSearch || category || resultFilter) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-8 px-2.5 text-xs text-muted-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                重置
              </Button>
            )}
          </FilterToolbar>

          {loading && items.length === 0 ? (
            <TableSkeleton rows={8} columns={7} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="未找到匹配的审计日志"
              description="尝试放宽筛选分类或关键字"
            />
          ) : (
            <div className="space-y-2">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[140px]">时间</TableHead>
                    <TableHead>操作人</TableHead>
                    <TableHead>分类 / 动作</TableHead>
                    <TableHead>请求路由</TableHead>
                    <TableHead>来源 IP</TableHead>
                    <TableHead>结果</TableHead>
                    <TableHead className="text-right">详情</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((log) => {
                    const ok = isSuccessVal(log.success)
                    return (
                      <TableRow key={log.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatTs(log.created_at)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            {log.user_id > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  inspectUser(log.user_id, log.username || `用户 #${log.user_id}`)
                                }
                                className="inline-flex items-center gap-1 text-xs font-medium text-foreground hover:text-primary transition-colors"
                              >
                                <User className="h-3 w-3 text-muted-foreground" />
                                <span>{log.username || `#${log.user_id}`}</span>
                              </button>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {log.username || 'system'}
                              </span>
                            )}
                            {log.actor_role >= 10 && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                {roleLabel(log.actor_role)}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {log.category && (
                              <Badge variant="secondary" className="font-mono text-[10px]">
                                {log.category}
                              </Badge>
                            )}
                            <span className="font-mono text-xs text-foreground">
                              {log.action || '-'}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[240px]">
                          {log.route ? (
                            <div className="font-mono text-xs truncate" title={`${log.method} ${log.route}`}>
                              {log.method && (
                                <span className="text-muted-foreground mr-1.5">{log.method}</span>
                              )}
                              <span>{log.route}</span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground truncate block max-w-[220px]">
                              {log.content || '-'}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {log.ip ? (
                            <button
                              type="button"
                              onClick={() => inspectIP(log.ip)}
                              className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground transition-colors"
                            >
                              <Globe className="h-3 w-3" />
                              {log.ip}
                            </button>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {ok ? (
                            <Badge variant="success" className="gap-1 text-[11px]">
                              <CheckCircle2 className="h-3 w-3" />
                              {log.status > 0 ? log.status : '成功'}
                            </Badge>
                          ) : (
                            <Badge variant="destructive" className="gap-1 text-[11px]">
                              <XCircle className="h-3 w-3" />
                              {log.status > 0 ? log.status : '失败'}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={() => setSelectedLog(log)}
                          >
                            <Eye className="h-3.5 w-3.5 mr-1" />
                            查看
                          </Button>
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
                onPageChange={setPage}
                onPageSizeChange={(next) => {
                  setPageSize(next)
                  setPage(1)
                }}
                loading={loading}
              />
            </div>
          )}
        </>
      )}

      {/* Right-side Audit Event Detail Sheet */}
      <Sheet open={!!selectedLog} onOpenChange={(o) => !o && setSelectedLog(null)}>
        <SheetContent side="right" className="sm:max-w-lg w-full flex flex-col p-0 gap-0 overflow-hidden">
          <SheetHeader className="pr-10">
            <SheetTitle className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-muted-foreground" />
              审计事件详情 #{selectedLog?.id}
            </SheetTitle>
            <SheetDescription className="font-mono text-xs pt-0.5">
              {selectedLog?.event_id || `记录时间 ${selectedLog ? formatTs(selectedLog.created_at) : ''}`}
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            {selectedLog && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: '操作账号', value: `${selectedLog.username || '-'} (#${selectedLog.user_id})` },
                    { label: '角色权限', value: `${roleLabel(selectedLog.actor_role)} (${selectedLog.actor_role})` },
                    { label: '事件分类', value: selectedLog.category || '-' },
                    { label: '执行动作', value: selectedLog.action || '-' },
                    { label: '认证方式', value: selectedLog.auth_method || '-' },
                    { label: '来源 IP', value: selectedLog.ip || '-' },
                    { label: 'HTTP 状态', value: selectedLog.status ? String(selectedLog.status) : '-' },
                    { label: '请求 ID', value: selectedLog.request_id || '-' },
                  ].map((field) => (
                    <div key={field.label} className="rounded-lg border border-border bg-card p-2.5">
                      <div className="text-[11px] text-muted-foreground">{field.label}</div>
                      <div className="font-mono font-medium text-foreground mt-0.5 break-all">
                        {field.value}
                      </div>
                    </div>
                  ))}
                </div>

                {selectedLog.route && (
                  <div className="rounded-lg border border-border bg-card p-3 space-y-1">
                    <div className="text-[11px] text-muted-foreground">请求路径</div>
                    <code className="font-mono text-xs block break-all">
                      {selectedLog.method} {selectedLog.route}
                    </code>
                  </div>
                )}

                {selectedLog.user_agent && (
                  <div className="rounded-lg border border-border bg-card p-3 space-y-1">
                    <div className="text-[11px] text-muted-foreground">User-Agent</div>
                    <div className="font-mono text-[11px] text-muted-foreground break-all">
                      {selectedLog.user_agent}
                    </div>
                  </div>
                )}

                {selectedLog.content && (
                  <div className="rounded-lg border border-border bg-card p-3 space-y-1.5">
                    <div className="text-[11px] text-muted-foreground">事件内容摘要</div>
                    <pre className="font-mono text-xs whitespace-pre-wrap break-words text-foreground bg-muted/40 rounded p-2.5">
                      {selectedLog.content}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </SheetBody>
        </SheetContent>
      </Sheet>
    </div>
  )
}
