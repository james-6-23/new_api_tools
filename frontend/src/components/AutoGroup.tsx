import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import {
  Users,
  UserPlus,
  Settings,
  Clock,
  Loader2,
  RefreshCw,
  Play,
  RotateCcw,
  Github,
  MessageCircle,
  Send,
  Key,
  Shield,
  ArrowRight,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Badge } from './ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'
import { Select } from './ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { StatCard } from './StatCard'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import { cn } from '../lib/utils'

interface GroupInfo {
  group_name: string
  user_count: number
}

interface UserInfo {
  id: number
  username: string
  display_name: string
  email: string
  group: string
  source: string
  status: number
  created_time: number
}

interface LogEntry {
  id: number
  user_id: number
  username: string
  old_group: string
  new_group: string
  action: string
  source: string
  operator: string
  created_at: number
}

interface Config {
  enabled: boolean
  mode: string
  target_group: string
  source_rules: Record<string, string>
  scan_interval_minutes: number
  auto_scan_enabled: boolean
  whitelist_ids: number[]
  last_scan_time: number
}

interface Stats {
  pending_count: number
  total_assigned: number
  last_scan_time: number
  next_scan_time: number
  enabled: boolean
  auto_scan_enabled: boolean
}

const SOURCE_LABELS: Record<string, { label: string; icon: typeof Github }> = {
  github: { label: 'GitHub', icon: Github },
  wechat: { label: '微信', icon: MessageCircle },
  telegram: { label: 'Telegram', icon: Send },
  discord: { label: 'Discord', icon: MessageCircle },
  oidc: { label: 'OIDC', icon: Shield },
  linux_do: { label: 'LinuxDO', icon: Users },
  password: { label: '密码注册', icon: Key },
}

function formatTime(ts: number) {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function AutoGroup() {
  const { token } = useAuth()
  const { inspectUser } = useInspector()
  const { showToast } = useToast()

  const [activeTab, setActiveTab] = useState<'config' | 'preview' | 'logs'>('config')

  const [config, setConfig] = useState<Config | null>(null)
  const [configLoading, setConfigLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [groups, setGroups] = useState<GroupInfo[]>([])
  const [stats, setStats] = useState<Stats | null>(null)

  const [previewUsers, setPreviewUsers] = useState<UserInfo[]>([])
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewPage, setPreviewPage] = useState(1)
  const [previewTotal, setPreviewTotal] = useState(0)
  const [previewTotalPages, setPreviewTotalPages] = useState(0)

  const [logs, setLogs] = useState<LogEntry[]>([])
  const [logsLoading, setLogsLoading] = useState(false)
  const [logsPage, setLogsPage] = useState(1)
  const [logsTotal, setLogsTotal] = useState(0)
  const [logsTotalPages, setLogsTotalPages] = useState(0)

  const [scanning, setScanning] = useState(false)
  const [reverting, setReverting] = useState<number | null>(null)

  const [localScanInterval, setLocalScanInterval] = useState<string>('')
  const [localWhitelist, setLocalWhitelist] = useState<string>('')

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchConfig = useCallback(async () => {
    setConfigLoading(true)
    try {
      const response = await fetch(`${apiUrl}/api/auto-group/config`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setConfig(data.data)
      }
    } catch (error) {
      console.error('Failed to fetch config:', error)
    } finally {
      setConfigLoading(false)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchGroups = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/auto-group/groups`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setGroups(data.data.items)
      }
    } catch (error) {
      console.error('Failed to fetch groups:', error)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchStats = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/auto-group/stats`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setStats(data.data)
      }
    } catch (error) {
      console.error('Failed to fetch stats:', error)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchPreviewUsers = useCallback(async () => {
    setPreviewLoading(true)
    try {
      const params = new URLSearchParams({
        page: previewPage.toString(),
        page_size: '20',
      })
      const response = await fetch(`${apiUrl}/api/auto-group/preview?${params}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setPreviewUsers(data.data.items)
        setPreviewTotal(data.data.total)
        setPreviewTotalPages(data.data.total_pages)
      }
    } catch (error) {
      console.error('Failed to fetch preview users:', error)
    } finally {
      setPreviewLoading(false)
    }
  }, [apiUrl, getAuthHeaders, previewPage])

  const fetchLogs = useCallback(async () => {
    setLogsLoading(true)
    try {
      const params = new URLSearchParams({
        page: logsPage.toString(),
        page_size: '20',
      })
      const response = await fetch(`${apiUrl}/api/auto-group/logs?${params}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setLogs(data.data.items)
        setLogsTotal(data.data.total)
        setLogsTotalPages(data.data.total_pages)
      }
    } catch (error) {
      console.error('Failed to fetch logs:', error)
    } finally {
      setLogsLoading(false)
    }
  }, [apiUrl, getAuthHeaders, logsPage])

  const saveConfig = async (updates: Partial<Config>) => {
    setSaving(true)
    try {
      const response = await fetch(`${apiUrl}/api/auto-group/config`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(updates),
      })
      const data = await response.json()
      if (data.success) {
        setConfig(data.data)
        fetchStats()
        showToast('success', '配置已保存')
      } else {
        showToast('error', data.message || '保存失败')
      }
    } catch {
      showToast('error', '网络错误')
    } finally {
      setSaving(false)
    }
  }

  const runScan = async (dryRun: boolean) => {
    setScanning(true)
    try {
      const response = await fetch(`${apiUrl}/api/auto-group/scan?dry_run=${dryRun}`, {
        method: 'POST',
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        const s = data.data.stats
        if (dryRun) {
          showToast('success', `试运行完成: ${s.total} 个用户, ${s.assigned} 个将被分配`)
        } else {
          showToast('success', `扫描完成: ${s.assigned} 个用户已分配`)
        }
        fetchStats()
        fetchPreviewUsers()
        fetchLogs()
      } else {
        showToast('error', data.data?.message || '扫描失败')
      }
    } catch {
      showToast('error', '网络错误')
    } finally {
      setScanning(false)
    }
  }

  const revertUser = async (logId: number) => {
    setReverting(logId)
    try {
      const response = await fetch(`${apiUrl}/api/auto-group/revert`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ log_id: logId }),
      })
      const data = await response.json()
      if (data.success) {
        showToast('success', data.message)
        fetchLogs()
        fetchStats()
      } else {
        showToast('error', data.message || '恢复失败')
      }
    } catch {
      showToast('error', '网络错误')
    } finally {
      setReverting(null)
    }
  }

  useEffect(() => {
    fetchConfig()
    fetchGroups()
    fetchStats()
  }, [fetchConfig, fetchGroups, fetchStats])

  useEffect(() => {
    if (config) {
      setLocalScanInterval(String(config.scan_interval_minutes || 60))
      setLocalWhitelist((config.whitelist_ids || []).join(', '))
    }
  }, [config])

  useEffect(() => {
    if (activeTab === 'preview') fetchPreviewUsers()
    if (activeTab === 'logs') fetchLogs()
  }, [activeTab, fetchPreviewUsers, fetchLogs])

  const handleRefreshAll = () => {
    fetchConfig()
    fetchGroups()
    fetchStats()
    if (activeTab === 'preview') fetchPreviewUsers()
    if (activeTab === 'logs') fetchLogs()
  }

  const renderSourceBadge = (source: string) => {
    const info = SOURCE_LABELS[source] || { label: source || '未知', icon: Users }
    const Icon = info.icon
    return (
      <Badge variant="outline" className="gap-1 text-[11px] font-normal">
        <Icon className="h-3 w-3 text-muted-foreground" />
        {info.label}
      </Badge>
    )
  }

  const targetGroupOptions = groups.filter((g) => g.group_name !== 'default')

  return (
    <div className="space-y-5">
      <PageHeader
        title="自动分组"
        description="基于注册来源或全局默认规则，自动将 default 组新用户编排迁移至指定目标分组"
        badge={
          stats ? (
            <Badge
              variant={stats.enabled ? 'success' : 'secondary'}
              className="text-[11px] font-normal"
            >
              {stats.enabled ? '调度已开启' : '未启用'}
            </Badge>
          ) : undefined
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={configLoading}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', configLoading && 'animate-spin')} />
            刷新
          </Button>
        }
      />

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="待分配用户"
          value={stats?.pending_count ?? 0}
          subValue="当前处于 default 组"
          icon={Users}
        />
        <StatCard
          title="累计已分配"
          value={stats?.total_assigned ?? 0}
          subValue="历史自动迁移人次"
          icon={UserPlus}
          color="emerald"
        />
        <StatCard
          title="上次扫描"
          value={stats?.last_scan_time ? formatTime(stats.last_scan_time) : '-'}
          subValue={
            stats?.auto_scan_enabled && stats?.next_scan_time
              ? `下次 ${formatTime(stats.next_scan_time)}`
              : '手动触发或未开启定时'
          }
          icon={Clock}
        />
        <StatCard
          title="功能状态"
          value={stats?.enabled ? '已启用' : '未启用'}
          subValue={stats?.auto_scan_enabled ? '后台定时扫描运行中' : '仅手动执行扫描'}
          icon={Settings}
          color={stats?.enabled ? 'emerald' : 'gray'}
        />
      </div>

      {/* Standardized Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'config' | 'preview' | 'logs')}
        className="w-full"
      >
        <TabsList className="w-fit">
          <TabsTrigger value="config" className="gap-1.5">
            <Settings className="h-3.5 w-3.5" />
            配置设置
          </TabsTrigger>
          <TabsTrigger value="preview" className="gap-1.5">
            <Users className="h-3.5 w-3.5" />
            待分配预览
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            分配日志
          </TabsTrigger>
        </TabsList>

        {/* Config Tab */}
        <TabsContent value="config" className="mt-5">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold">分组编排策略</CardTitle>
              <CardDescription>
                配置新注册用户的目标组映射、定时扫描周期以及免迁移用户白名单
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              {configLoading && !config ? (
                <div className="space-y-4 py-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : config ? (
                <div className="divide-y divide-border">
                  {/* Enable/Disable */}
                  <div className="py-4 first:pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-foreground flex items-center gap-2">
                        启用自动分组
                        <Badge
                          variant={config.enabled ? 'success' : 'secondary'}
                          className="text-[10px] px-1.5 py-0"
                        >
                          {config.enabled ? '已启用' : '未启用'}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        开启后允许手动或定时将 <code className="font-mono">default</code>{' '}
                        组账户迁移至目标组
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={config.enabled ? 'outline' : 'default'}
                      onClick={() => saveConfig({ enabled: !config.enabled })}
                      disabled={saving}
                      className="h-8 text-xs shrink-0"
                    >
                      {config.enabled ? '停用功能' : '立即启用'}
                    </Button>
                  </div>

                  {/* Mode Selection & Rules */}
                  <div className="py-4 space-y-4">
                    <div className="space-y-1.5 max-w-md">
                      <label className="text-sm font-medium text-foreground">分组模式</label>
                      <Select
                        value={config.mode}
                        onChange={(e) => saveConfig({ mode: e.target.value })}
                        disabled={saving}
                        className="h-9 text-xs"
                      >
                        <option value="simple">简单模式 — 所有新用户统一分配到同一分组</option>
                        <option value="by_source">按来源分组 — 根据注册渠道分配到不同分组</option>
                      </Select>
                    </div>

                    {config.mode === 'simple' && (
                      <div className="space-y-1.5 max-w-md">
                        <label className="text-sm font-medium text-foreground">目标分组</label>
                        <Select
                          value={config.target_group}
                          onChange={(e) => saveConfig({ target_group: e.target.value })}
                          disabled={saving}
                          className="h-9 text-xs"
                        >
                          <option value="">-- 请选择目标分组 --</option>
                          {targetGroupOptions.map((g) => (
                            <option key={g.group_name} value={g.group_name}>
                              {g.group_name}
                            </option>
                          ))}
                        </Select>
                        <p className="text-xs text-muted-foreground">
                          所有处于 <code className="font-mono">default</code> 组的新用户将被迁移至此分组
                        </p>
                      </div>
                    )}

                    {config.mode === 'by_source' && (
                      <div className="space-y-2.5">
                        <div>
                          <div className="text-sm font-medium text-foreground">按注册来源映射规则</div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            为各认证渠道指定目标分组；选择「不处理」则保留在 default 组
                          </p>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/20 divide-y divide-border max-w-xl">
                          {Object.entries(SOURCE_LABELS).map(([source, info]) => (
                            <div
                              key={source}
                              className="flex items-center justify-between gap-4 px-3.5 py-2.5"
                            >
                              <div className="flex items-center gap-2 text-xs font-medium text-foreground w-32 shrink-0">
                                <info.icon className="h-3.5 w-3.5 text-muted-foreground" />
                                <span>{info.label}</span>
                              </div>
                              <Select
                                value={config.source_rules[source] || ''}
                                onChange={(e) =>
                                  saveConfig({
                                    source_rules: {
                                      ...config.source_rules,
                                      [source]: e.target.value,
                                    },
                                  })
                                }
                                disabled={saving}
                                className="h-8 text-xs flex-1"
                              >
                                <option value="">-- 不处理 --</option>
                                {targetGroupOptions.map((g) => (
                                  <option key={g.group_name} value={g.group_name}>
                                    {g.group_name}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Auto Scan */}
                  <div className="py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-foreground flex items-center gap-2">
                          后台定时扫描
                          <Badge
                            variant={config.auto_scan_enabled ? 'success' : 'secondary'}
                            className="text-[10px] px-1.5 py-0"
                          >
                            {config.auto_scan_enabled ? '定时开启' : '未开启'}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          开启后系统按设定的分钟周期自动扫描并执行分组迁移
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={config.auto_scan_enabled ? 'outline' : 'default'}
                        onClick={() =>
                          saveConfig({ auto_scan_enabled: !config.auto_scan_enabled })
                        }
                        disabled={saving}
                        className="h-8 text-xs shrink-0"
                      >
                        {config.auto_scan_enabled ? '关闭定时' : '开启定时'}
                      </Button>
                    </div>

                    {config.auto_scan_enabled && (
                      <div className="flex items-center gap-2.5 pt-1">
                        <label className="text-xs font-medium text-muted-foreground">
                          扫描间隔（分钟，回车或失焦保存）：
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={1440}
                          value={localScanInterval}
                          onChange={(e) => setLocalScanInterval(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              saveConfig({
                                scan_interval_minutes: parseInt(localScanInterval, 10) || 60,
                              })
                            }
                          }}
                          onBlur={() => {
                            saveConfig({
                              scan_interval_minutes: parseInt(localScanInterval, 10) || 60,
                            })
                          }}
                          disabled={saving}
                          className="h-8 w-28 text-xs font-mono tabular-nums"
                        />
                      </div>
                    )}
                  </div>

                  {/* Whitelist */}
                  <div className="py-4 last:pb-1 space-y-1.5">
                    <label className="text-sm font-medium text-foreground">免迁移白名单用户 ID</label>
                    <p className="text-xs text-muted-foreground">
                      白名单中的账户将永久保留在原组不被自动迁移，多个 ID 用英文逗号分隔（回车或失焦保存）
                    </p>
                    <Input
                      value={localWhitelist}
                      onChange={(e) => setLocalWhitelist(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const ids = localWhitelist
                            .split(',')
                            .map((s) => parseInt(s.trim(), 10))
                            .filter((n) => !isNaN(n))
                          saveConfig({ whitelist_ids: ids })
                        }
                      }}
                      onBlur={() => {
                        const ids = localWhitelist
                          .split(',')
                          .map((s) => parseInt(s.trim(), 10))
                          .filter((n) => !isNaN(n))
                        saveConfig({ whitelist_ids: ids })
                      }}
                      placeholder="例如: 1, 2, 3"
                      disabled={saving}
                      className="h-8 max-w-md text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={Settings}
                  title="加载配置失败"
                  description="未能读取自动分组配置，请点击右上角刷新重试"
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Preview Tab */}
        <TabsContent value="preview" className="mt-5 space-y-4">
          <FilterToolbar
            rightSlot={
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => runScan(true)}
                  disabled={scanning || !config?.enabled}
                  className="h-8 text-xs gap-1.5"
                >
                  {scanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  试运行
                </Button>
                <Button
                  size="sm"
                  onClick={() => runScan(false)}
                  disabled={scanning || !config?.enabled}
                  className="h-8 text-xs gap-1.5"
                >
                  {scanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  执行分配
                </Button>
              </div>
            }
          >
            <span className="text-xs font-medium text-foreground">待分配用户预览</span>
            {config?.enabled && (
              <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
                共 {previewTotal.toLocaleString('zh-CN')} 人
              </Badge>
            )}
          </FilterToolbar>

          {!config?.enabled ? (
            <EmptyState
              icon={Settings}
              title="自动分组尚未启用"
              description="请先在「配置设置」标签页启用自动分组并设定目标组映射规则"
              action={
                <Button variant="outline" size="sm" onClick={() => setActiveTab('config')}>
                  前往配置设置
                </Button>
              }
            />
          ) : previewLoading && previewUsers.length === 0 ? (
            <TableSkeleton rows={6} columns={5} />
          ) : previewUsers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="没有待分配的用户"
              description="当前 default 组中没有符合自动迁移规则的新注册用户"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-20">ID</TableHead>
                    <TableHead>用户名</TableHead>
                    <TableHead>当前分组</TableHead>
                    <TableHead>注册来源</TableHead>
                    <TableHead>注册时间</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                        #{user.id}
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => inspectUser(user.id, user.username)}
                          className="text-sm font-medium text-foreground hover:text-primary hover:underline underline-offset-4"
                          title="点击查看用户画像"
                        >
                          {user.username}
                        </button>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {user.group || 'default'}
                        </Badge>
                      </TableCell>
                      <TableCell>{renderSourceBadge(user.source)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground tabular-nums">
                        {formatTime(user.created_time)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <PaginationBar
                page={previewPage}
                totalPages={previewTotalPages}
                total={previewTotal}
                onPageChange={setPreviewPage}
                loading={previewLoading}
              />
            </>
          )}
        </TabsContent>

        {/* Logs Tab */}
        <TabsContent value="logs" className="mt-5 space-y-4">
          <FilterToolbar
            rightSlot={
              <Button
                variant="outline"
                size="sm"
                onClick={fetchLogs}
                disabled={logsLoading}
                className="h-8 text-xs gap-1.5"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', logsLoading && 'animate-spin')} />
                刷新日志
              </Button>
            }
          >
            <span className="text-xs font-medium text-foreground">分组变更审计日志</span>
            <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
              共 {logsTotal.toLocaleString('zh-CN')} 条
            </Badge>
          </FilterToolbar>

          {logsLoading && logs.length === 0 ? (
            <TableSkeleton rows={6} columns={7} />
          ) : logs.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="暂无分配日志记录"
              description="执行自动分组扫描或回滚恢复后将在此生成审计记录"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>时间</TableHead>
                    <TableHead>用户</TableHead>
                    <TableHead>分组变更</TableHead>
                    <TableHead>来源</TableHead>
                    <TableHead>动作</TableHead>
                    <TableHead>执行者</TableHead>
                    <TableHead className="w-20 text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                        {formatTime(log.created_at)}
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => inspectUser(log.user_id, log.username)}
                          className="text-sm font-medium text-foreground hover:text-primary hover:underline underline-offset-4"
                          title="点击查看用户画像"
                        >
                          {log.username}
                        </button>
                        <span className="text-xs font-mono tabular-nums text-muted-foreground ml-1.5">
                          #{log.user_id}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="inline-flex items-center gap-1.5">
                          <Badge variant="outline" className="font-mono text-[11px] text-muted-foreground">
                            {log.old_group}
                          </Badge>
                          <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {log.new_group}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>{renderSourceBadge(log.source)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={log.action === 'assign' ? 'success' : 'secondary'}
                          className="text-[11px]"
                        >
                          {log.action === 'assign' ? '分配' : '恢复'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground font-mono">
                        {log.operator}
                      </TableCell>
                      <TableCell className="text-right">
                        {log.action === 'assign' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            onClick={() => revertUser(log.id)}
                            disabled={reverting === log.id}
                            title="回滚至原分组"
                          >
                            {reverting === log.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <>
                                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                                恢复
                              </>
                            )}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <PaginationBar
                page={logsPage}
                totalPages={logsTotalPages}
                total={logsTotal}
                onPageChange={setLogsPage}
                loading={logsLoading}
              />
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
