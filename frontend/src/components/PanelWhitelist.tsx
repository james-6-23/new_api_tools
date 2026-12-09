import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { Loader2, Plus, RefreshCw, Search, Shield, Trash2, Users } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Badge } from './ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import { PageHeader, EmptyState, DensityToggle } from './ui/page-shell'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { cn } from '../lib/utils'

interface WLUser {
  id: number
  username: string
  display_name?: string
  role?: number
  status?: number
  missing?: boolean
}

interface WLData {
  user_ids: number[]
  exclude_admins: boolean
  items: WLUser[]
  resolved_count: number
  resolved_ids: number[]
}

export function PanelWhitelist() {
  const { token } = useAuth()
  const { inspectUser } = useInspector()
  const { showToast } = useToast()
  const apiUrl = import.meta.env.VITE_API_URL || ''

  const [data, setData] = useState<WLData | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [searchQ, setSearchQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<WLUser[]>([])
  const [manualId, setManualId] = useState('')

  const headers = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`${apiUrl}/api/panel-whitelist`, { headers: headers() })
      const json = await res.json()
      if (json.success) setData(json.data)
      else showToast('error', json.error?.message || '加载失败')
    } catch {
      showToast('error', '网络错误')
    } finally {
      setLoading(false)
    }
  }, [apiUrl, headers, showToast])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const toggleExcludeAdmins = async (checked: boolean) => {
    setSaving(true)
    try {
      const res = await fetch(`${apiUrl}/api/panel-whitelist`, {
        method: 'PUT',
        headers: headers(),
        body: JSON.stringify({
          user_ids: data?.user_ids || [],
          exclude_admins: checked,
        }),
      })
      const json = await res.json()
      if (json.success) {
        setData(json.data)
        showToast('success', '已更新：排除管理员')
      } else showToast('error', json.error?.message || '保存失败')
    } catch {
      showToast('error', '网络错误')
    } finally {
      setSaving(false)
    }
  }

  const addUser = async (userId: number) => {
    setSaving(true)
    try {
      const res = await fetch(`${apiUrl}/api/panel-whitelist/add`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ user_id: userId }),
      })
      const json = await res.json()
      if (json.success) {
        setData(json.data)
        showToast('success', `用户 #${userId} 已加入白名单`)
        setResults((prev) => prev.filter((u) => u.id !== userId))
      } else showToast('error', json.error?.message || '添加失败')
    } catch {
      showToast('error', '网络错误')
    } finally {
      setSaving(false)
    }
  }

  const removeUser = async (userId: number) => {
    setSaving(true)
    try {
      const res = await fetch(`${apiUrl}/api/panel-whitelist/remove`, {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ user_id: userId }),
      })
      const json = await res.json()
      if (json.success) {
        setData(json.data)
        showToast('success', `用户 #${userId} 已移除`)
      } else showToast('error', json.error?.message || '移除失败')
    } catch {
      showToast('error', '网络错误')
    } finally {
      setSaving(false)
    }
  }

  const doSearch = async () => {
    const q = searchQ.trim()
    if (!q) return
    setSearching(true)
    try {
      const res = await fetch(
        `${apiUrl}/api/panel-whitelist/search?q=${encodeURIComponent(q)}`,
        {
          headers: headers(),
        }
      )
      const json = await res.json()
      if (json.success) setResults(Array.isArray(json.data) ? json.data : [])
      else showToast('error', json.error?.message || '搜索失败')
    } catch {
      showToast('error', '网络错误')
    } finally {
      setSearching(false)
    }
  }

  const addManual = async () => {
    const id = Number(manualId.trim())
    if (!Number.isFinite(id) || id <= 0) {
      showToast('error', '请输入有效的用户 ID')
      return
    }
    await addUser(id)
    setManualId('')
  }

  const inList = new Set(data?.user_ids || [])

  return (
    <div className="space-y-5">
      <PageHeader
        title="全局面板白名单"
        description="白名单账号会从充值记录、风控榜单、IP 分析、日志分析、令牌列表、用户列表与仪表盘排行中自动过滤，与 AI 封禁白名单相互独立"
        badge={
          data ? (
            <div className="inline-flex items-center gap-1.5">
              <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
                显式 {data.user_ids?.length ?? 0}
              </Badge>
              <Badge variant="outline" className="text-[11px] font-normal tabular-nums">
                实际过滤 {data.resolved_count ?? 0}
              </Badge>
            </div>
          ) : undefined
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={fetchData}
            disabled={loading}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            刷新
          </Button>
        }
      />

      {loading && !data ? (
        <div className="space-y-4">
          <Skeleton className="h-16 w-full" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Skeleton className="h-56 lg:col-span-5" />
            <div className="lg:col-span-7">
              <TableSkeleton rows={5} columns={3} />
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Admin Auto-Exclusion Toggle */}
          <Card>
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="h-8 w-8 rounded-md border border-border bg-muted/60 flex items-center justify-center shrink-0 mt-0.5">
                  <Shield className="h-4 w-4 text-muted-foreground" />
                </div>
                <div>
                  <div className="text-sm font-medium text-foreground flex items-center gap-2">
                    自动排除管理员
                    <Badge
                      variant={data?.exclude_admins ? 'success' : 'secondary'}
                      className="text-[10px] px-1.5 py-0"
                    >
                      {data?.exclude_admins ? '已开启' : '已关闭'}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    开启后，NewAPI 中 <code className="font-mono">role ≥ 10</code>{' '}
                    的管理员与超级管理员自动从各统计面板隐藏（推荐开启）
                  </div>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-input accent-foreground cursor-pointer"
                  checked={!!data?.exclude_admins}
                  disabled={saving}
                  onChange={(e) => toggleExcludeAdmins(e.target.checked)}
                />
                <span className="text-xs font-medium text-foreground">排除管理员账户</span>
              </label>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Search & Add */}
            <Card className="lg:col-span-5">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Search className="h-4 w-4 text-muted-foreground" />
                  检索或按 ID 添加
                </CardTitle>
                <CardDescription>
                  按用户名或 ID 搜索添加测试号、巡检号进入面板过滤白名单
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="flex gap-2">
                  <Input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="输入用户名或用户 ID..."
                    onKeyDown={(e) => e.key === 'Enter' && doSearch()}
                    className="h-8 text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={doSearch}
                    disabled={searching || !searchQ.trim()}
                    className="h-8 text-xs shrink-0"
                  >
                    {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '搜索'}
                  </Button>
                </div>

                <div className="flex gap-2">
                  <Input
                    value={manualId}
                    onChange={(e) => setManualId(e.target.value)}
                    placeholder="直接输入用户 ID（如 1024）"
                    onKeyDown={(e) => e.key === 'Enter' && addManual()}
                    className="h-8 text-xs font-mono tabular-nums"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={addManual}
                    disabled={saving || !manualId.trim()}
                    className="h-8 text-xs shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5 mr-1" />
                    添加
                  </Button>
                </div>

                {results.length > 0 && (
                  <div className="rounded-lg border border-border bg-muted/20 divide-y divide-border max-h-60 overflow-y-auto custom-scrollbar">
                    {results.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => inspectUser(u.id, u.username)}
                            className="font-medium text-foreground hover:text-primary hover:underline underline-offset-4 truncate"
                            title="点击查看用户画像"
                          >
                            {u.username}
                          </button>
                          <span className="font-mono tabular-nums text-muted-foreground">
                            #{u.id}
                          </span>
                          {(u.role ?? 0) >= 10 && (
                            <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                              管理员
                            </Badge>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant={inList.has(u.id) ? 'ghost' : 'outline'}
                          className="h-7 px-2.5 text-xs shrink-0"
                          disabled={saving || inList.has(u.id)}
                          onClick={() => addUser(u.id)}
                        >
                          {inList.has(u.id) ? '已添加' : '加入'}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Right: Whitelisted Users Table */}
            <div className="lg:col-span-7 space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-semibold text-foreground">已加入显式白名单</span>
                  <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
                    {data?.items?.length ?? 0} 人
                  </Badge>
                </div>
                <DensityToggle />
              </div>

              {(data?.items?.length ?? 0) === 0 ? (
                <EmptyState
                  icon={Shield}
                  title="暂无显式白名单用户"
                  description={
                    data?.exclude_admins
                      ? '管理员账户已通过「自动排除管理员」自动隐藏；可在左侧额外加入普通测试账号'
                      : '可在左侧按用户名检索或输入用户 ID 加入面板过滤白名单'
                  }
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20">ID</TableHead>
                      <TableHead>用户</TableHead>
                      <TableHead>角色</TableHead>
                      <TableHead className="w-16 text-right">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data!.items.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                          #{u.id}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2 flex-wrap">
                            {u.missing ? (
                              <span className="text-sm text-muted-foreground font-mono">
                                #{u.id}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => inspectUser(u.id, u.username)}
                                className="text-sm font-medium text-foreground hover:text-primary hover:underline underline-offset-4"
                                title="点击查看用户画像"
                              >
                                {u.username || `#${u.id}`}
                              </button>
                            )}
                            {u.display_name && u.display_name !== u.username && (
                              <span className="text-xs text-muted-foreground">
                                ({u.display_name})
                              </span>
                            )}
                            {u.missing && (
                              <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                                账户不存在
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {(u.role ?? 0) >= 100 ? (
                            <Badge variant="warning" className="text-[11px]">
                              Root
                            </Badge>
                          ) : (u.role ?? 0) >= 10 ? (
                            <Badge variant="secondary" className="text-[11px]">
                              管理员
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="text-[11px] font-normal text-muted-foreground"
                            >
                              普通用户
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            disabled={saving}
                            onClick={() => removeUser(u.id)}
                            title="移出面板白名单"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
