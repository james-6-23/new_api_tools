import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import {
  RefreshCw,
  ShieldBan,
  ShieldCheck,
  Loader2,
  Activity,
  AlertTriangle,
  Clock,
  Globe,
  ChevronDown,
  Ban,
  Eye,
  EyeOff,
  Settings,
  Check,
  X,
  Search,
  Timer,
  Filter,
  Cpu,
  Tag,
  Key,
  ArrowUpRight,
  Users,
} from 'lucide-react'
import { StatCard } from './StatCard'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card'
import { Button } from './ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from './ui/dialog'
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from './ui/sheet'
import { Badge, type BadgeProps } from './ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table'
import { Select } from './ui/select'
import { Input } from './ui/input'
import { Skeleton, TableSkeleton } from './ui/skeleton'
import {
  PageHeader,
  FilterToolbar,
  EmptyState,
  PaginationBar,
} from './ui/page-shell'
import { cn, isCloudflareIp } from '../lib/utils'
import {
  UserAnalysisDialog,
  BAN_REASONS,
  UNBAN_REASONS,
  RISK_FLAG_LABELS,
} from './UserAnalysisDialog'
import { ModelName } from './modelIcons'

type WindowKey = '1h' | '3h' | '6h' | '12h' | '24h' | '3d' | '7d'
type SortKey = 'requests' | 'quota' | 'failure_rate'
type RiskView = 'leaderboards' | 'banned_list' | 'ip_monitoring' | 'audit_logs' | 'ai_ban'

interface LeaderboardItem {
  user_id: number
  username: string
  user_status: number
  request_count: number
  failure_requests: number
  failure_rate: number
  quota_used: number
  prompt_tokens: number
  completion_tokens: number
  unique_ips: number
}

const WINDOW_LABELS: Record<WindowKey, string> = {
  '1h': '1小时内',
  '3h': '3小时内',
  '6h': '6小时内',
  '12h': '12小时内',
  '24h': '24小时内',
  '3d': '3天内',
  '7d': '7天内',
}

const WINDOW_SHORT_LABELS: Record<WindowKey, string> = {
  '1h': '1h',
  '3h': '3h',
  '6h': '6h',
  '12h': '12h',
  '24h': '24h',
  '3d': '3天',
  '7d': '7天',
}

const SORT_LABELS: Record<SortKey, string> = {
  requests: '请求次数',
  quota: '额度消耗',
  failure_rate: '失败率',
}

// Semantic 4-tier severity grouping (replaces 15+ neon rainbow badge styles)
const HIGH_RISK_KEYWORDS = [
  '请求频率过高',
  'HIGH_RPM',
  '多城市访问',
  'MANY_CITIES',
  '跨城跳跃',
  'GEO_JUMP',
  'IP快速切换',
  'IP_RAPID_SWITCH',
  '账号共享',
  '令牌泄露',
  '滥用',
  'AI建议',
  '黑名单',
]

const MEDIUM_RISK_KEYWORDS = [
  '多IP访问',
  'MANY_IPS',
  '跨境访问',
  'CROSS_BORDER',
  '失败率过高',
  'HIGH_FAILURE_RATE',
  '空回复率过高',
  'HIGH_EMPTY_RATE',
  'IP跳动异常',
  'IP_HOPPING',
  '多 IP',
]

const SAFE_UNBAN_KEYWORDS = ['误封', '风险已排除', '核实完成', '临时解封', '解封']

function getReasonBadgeVariant(reason: string): NonNullable<BadgeProps['variant']> {
  if (!reason) return 'secondary'
  if (SAFE_UNBAN_KEYWORDS.some((k) => reason.includes(k))) return 'success'
  if (HIGH_RISK_KEYWORDS.some((k) => reason.includes(k))) return 'destructive'
  if (MEDIUM_RISK_KEYWORDS.some((k) => reason.includes(k))) return 'warning'
  return 'secondary'
}

function getRiskFlagVariant(flag: string): NonNullable<BadgeProps['variant']> {
  if (
    flag === 'HIGH_RPM' ||
    flag === 'MANY_CITIES' ||
    flag === 'GEO_JUMP' ||
    flag === 'IP_RAPID_SWITCH'
  ) {
    return 'destructive'
  }
  return 'warning'
}

const renderReasonBadge = (reason: string | null) => {
  if (!reason) return <span className="text-xs text-muted-foreground">-</span>
  return (
    <Badge
      variant={getReasonBadgeVariant(reason)}
      className="font-normal text-xs max-w-[320px] truncate"
      title={reason}
    >
      {reason}
    </Badge>
  )
}

function formatNumber(n: number) {
  return (n || 0).toLocaleString('zh-CN')
}

function formatTime(ts: number) {
  if (!ts) return '-'
  return new Date(ts * 1000).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function formatQuota(quota: number) {
  return `$${((quota || 0) / 500000).toFixed(2)}`
}

function formatCountdown(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}:${secs.toString().padStart(2, '0')}` : `${secs}s`
}

const getIntervalLabel = (interval: number) => {
  switch (interval) {
    case 0:
      return '关闭'
    case 10:
      return '10 秒'
    case 30:
      return '30 秒'
    case 60:
      return '1 分钟'
    case 120:
      return '2 分钟'
    case 300:
      return '5 分钟'
    case 600:
      return '10 分钟'
    default:
      return '关闭'
  }
}

interface BanRecordItem {
  id: number
  action: 'ban' | 'unban'
  user_id: number
  username: string
  operator: string
  reason: string
  context: Record<string, any> & {
    disable_tokens?: boolean
    enable_tokens?: boolean
    token_id?: number
    token_name?: string
    source?: string
  }
  created_at: number
}

interface BannedUserItem {
  id: number
  username: string
  display_name: string
  email: string
  quota: number
  used_quota: number
  request_count: number
  banned_at: number | null
  ban_reason: string | null
  ban_operator: string | null
  ban_context: Record<string, any> | null
}

interface IPStats {
  total_users: number
  enabled_count: number
  disabled_count: number
  enabled_percentage: number
  unique_ips_24h: number
}

interface SharedIPItem {
  ip: string
  token_count: number
  user_count: number
  request_count: number
  tokens: Array<{
    token_id: number
    token_name: string
    user_id: number
    username: string
    request_count: number
  }>
}

interface MultiIPTokenItem {
  token_id: number
  token_name: string
  user_id: number
  username: string
  ip_count: number
  request_count: number
  ips: Array<{ ip: string; request_count: number }>
}

interface MultiIPUserItem {
  user_id: number
  username: string
  ip_count: number
  request_count: number
  top_ips: Array<{ ip: string; request_count: number }>
}

interface AiAuditLogItem {
  id: number
  scan_id: string
  status: string
  window: string
  total_scanned: number
  total_processed: number
  banned_count: number
  warned_count: number
  skipped_count: number
  error_count: number
  dry_run: boolean
  elapsed_seconds: number
  error_message: string
  details: any
  created_at: number
}

// URL 路径映射 (History API)
const VIEW_PATH_MAP: Record<string, RiskView> = {
  '': 'leaderboards',
  leaderboards: 'leaderboards',
  ip: 'ip_monitoring',
  ip_monitoring: 'ip_monitoring',
  banned: 'banned_list',
  banned_list: 'banned_list',
  audit: 'audit_logs',
  audit_logs: 'audit_logs',
  ai: 'ai_ban',
  ai_ban: 'ai_ban',
}

const PATH_VIEW_MAP: Record<RiskView, string> = {
  leaderboards: '',
  ip_monitoring: 'ip',
  banned_list: 'banned',
  audit_logs: 'audit',
  ai_ban: 'ai',
}

function getInitialView(): RiskView {
  const pathname = window.location.pathname
  const match = pathname.match(/\/risk(?:\/(\w+))?/)
  if (match && match[1]) {
    return VIEW_PATH_MAP[match[1]] || 'leaderboards'
  }
  const hash = window.location.hash
  const hashMatch = hash.match(/#risk(?:[/-](\w+))?/)
  if (hashMatch && hashMatch[1]) {
    const view = VIEW_PATH_MAP[hashMatch[1]] || 'leaderboards'
    const subPath = PATH_VIEW_MAP[view]
    const newPath = subPath ? `/risk/${subPath}` : '/risk'
    window.history.replaceState(null, '', newPath)
    return view
  }
  return 'leaderboards'
}

function formatSourceLabel(source?: string) {
  if (!source) return ''
  switch (source) {
    case 'risk_center':
      return '风控中心'
    case 'ip_monitoring':
      return 'IP 监控'
    case 'ban_records':
      return '人工审计'
    case 'ai_auto_ban':
      return 'AI 巡检'
    default:
      return source
  }
}

export function RealtimeRanking() {
  const { token } = useAuth()
  const { inspectToken, inspectIP } = useInspector()
  const { showToast } = useToast()
  const apiUrl = import.meta.env.VITE_API_URL || ''

  const allWindows = useMemo<WindowKey[]>(() => ['1h', '3h', '6h', '12h', '24h', '3d', '7d'], [])
  const windows = useMemo<WindowKey[]>(() => ['1h', '3h', '6h', '12h'], [])
  const extendedWindows = useMemo<WindowKey[]>(() => ['24h', '3d', '7d'], [])
  const [selectedWindow, setSelectedWindow] = useState<WindowKey>('24h')

  const [view, setView] = useState<RiskView>(getInitialView)

  const riskTabs = useMemo(
    () => [
      { id: 'leaderboards' as const, label: '实时排行', icon: Activity },
      { id: 'ip_monitoring' as const, label: 'IP 监控', icon: Globe },
      { id: 'banned_list' as const, label: '封禁列表', icon: ShieldBan },
      { id: 'audit_logs' as const, label: '审计日志', icon: Clock },
      { id: 'ai_ban' as const, label: 'AI 封禁', icon: Cpu },
    ],
    []
  )

  const [sortBy, setSortBy] = useState<SortKey>('requests')
  const [data, setData] = useState<Record<WindowKey, LeaderboardItem[]>>({
    '1h': [],
    '3h': [],
    '6h': [],
    '12h': [],
    '24h': [],
    '3d': [],
    '7d': [],
  })
  const [generatedAt, setGeneratedAt] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState<WindowKey | 'all' | null>(null)

  const LEADERBOARD_REFRESH_KEY = 'risk_leaderboard_refresh_interval'
  const IP_REFRESH_KEY = 'risk_ip_refresh_interval'
  const [refreshInterval, setRefreshInterval] = useState(() => {
    const saved = localStorage.getItem(LEADERBOARD_REFRESH_KEY)
    return saved ? parseInt(saved, 10) : 60
  })
  const [countdown, setCountdown] = useState(() => {
    const saved = localStorage.getItem(LEADERBOARD_REFRESH_KEY)
    return saved ? parseInt(saved, 10) : 60
  })
  const [systemScale, setSystemScale] = useState<string>('')

  const [ipRefreshInterval, setIpRefreshInterval] = useState(() => {
    const saved = localStorage.getItem(IP_REFRESH_KEY)
    return saved ? parseInt(saved, 10) : 60
  })
  const [ipCountdown, setIpCountdown] = useState(() => {
    const saved = localStorage.getItem(IP_REFRESH_KEY)
    return saved ? parseInt(saved, 10) : 60
  })

  const [dialogOpen, setDialogOpen] = useState(false)
  const [selected, setSelected] = useState<{
    item: LeaderboardItem
    window: WindowKey
    endTime?: number
  } | null>(null)
  const [mutating, setMutating] = useState(false)

  // 封禁列表状态
  const [bannedUsers, setBannedUsers] = useState<BannedUserItem[]>([])
  const [bannedLoading, setBannedLoading] = useState(false)
  const [bannedPage, setBannedPage] = useState(1)
  const [bannedTotalPages, setBannedTotalPages] = useState(1)
  const [bannedTotal, setBannedTotal] = useState(0)
  const [bannedSearch, setBannedSearch] = useState('')
  const [showIntervalDropdown, setShowIntervalDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowIntervalDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // 审计日志状态
  const [records, setRecords] = useState<BanRecordItem[]>([])
  const [recordsLoading, setRecordsLoading] = useState(false)
  const [recordsRefreshing, setRecordsRefreshing] = useState(false)
  const [recordsPage, setRecordsPage] = useState(1)
  const [recordsTotalPages, setRecordsTotalPages] = useState(1)
  const [auditActionFilter, setAuditActionFilter] = useState<'all' | 'ban' | 'unban'>('all')
  const [auditSearch, setAuditSearch] = useState('')

  // IP Monitoring states
  const [ipStats, setIpStats] = useState<IPStats | null>(null)
  const [sharedIps, setSharedIps] = useState<SharedIPItem[]>([])
  const [multiIpTokens, setMultiIpTokens] = useState<MultiIPTokenItem[]>([])
  const [multiIpUsers, setMultiIpUsers] = useState<MultiIPUserItem[]>([])

  const [ipPage, setIpPage] = useState({ shared: 1, tokens: 1, users: 1 })
  const ipPageSize = 10

  const [ipWindow, setIpWindow] = useState<WindowKey>('24h')
  const [ipLoading, setIpLoading] = useState(false)
  const [ipRefreshing, setIpRefreshing] = useState<{
    all: boolean
    shared: boolean
    tokens: boolean
    users: boolean
  }>({
    all: false,
    shared: false,
    tokens: false,
    users: false,
  })

  // User IP details dialog
  const [userIpsDialogOpen, setUserIpsDialogOpen] = useState(false)
  const [selectedUserForIps, setSelectedUserForIps] = useState<{
    id: number
    username: string
  } | null>(null)
  const [userIpsData, setUserIpsData] = useState<
    Array<{ ip: string; request_count: number; first_seen: number; last_seen: number }>
  >([])
  const [userIpsLoading, setUserIpsLoading] = useState(false)

  const [enableAllDialogOpen, setEnableAllDialogOpen] = useState(false)
  const [enableAllLoading, setEnableAllLoading] = useState(false)
  const [expandedSharedIps, setExpandedSharedIps] = useState<Set<string>>(new Set())
  const [expandedTokens, setExpandedTokens] = useState<Set<number>>(new Set())

  // 通用确认弹窗状态
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean
    title: string
    description: string
    onConfirm: () => void
    confirmText?: string
    variant?: 'default' | 'destructive'
  }>({ open: false, title: '', description: '', onConfirm: () => {} })

  // 封禁/解封确认弹窗状态
  const [banConfirmDialog, setBanConfirmDialog] = useState<{
    open: boolean
    type: 'ban' | 'unban'
    userId: number
    username: string
    displayName?: string
    reason: string
    disableTokens: boolean
    enableTokens: boolean
  }>({
    open: false,
    type: 'ban',
    userId: 0,
    username: '',
    reason: '',
    disableTokens: true,
    enableTokens: false,
  })

  // AI 自动封禁状态
  const [aiConfig, setAiConfig] = useState<{
    enabled: boolean
    dry_run: boolean
    model: string
    base_url: string
    has_api_key: boolean
    api_key?: string
    masked_api_key?: string
    scan_interval_minutes?: number
    whitelist_count?: number
    custom_prompt?: string
    default_prompt?: string
    whitelist_ips?: string[]
    blacklist_ips?: string[]
    excluded_models?: string[]
    excluded_groups?: string[]
    api_health?: {
      suspended: boolean
      consecutive_failures: number
      last_error: string | null
      cooldown_remaining: number
    }
  } | null>(null)

  const [availableGroups, setAvailableGroups] = useState<
    Array<{ group_name: string; requests: number }>
  >([])
  const [availableModelsForExclude, setAvailableModelsForExclude] = useState<
    Array<{ model_name: string; requests: number }>
  >([])
  const [excludeConfigLoading, setExcludeConfigLoading] = useState(false)

  const [aiAuditLogs, setAiAuditLogs] = useState<AiAuditLogItem[]>([])
  const [aiAuditLogsTotal, setAiAuditLogsTotal] = useState(0)
  const [aiAuditLogsLoading, setAiAuditLogsLoading] = useState(false)
  const [aiAuditLogsPage, setAiAuditLogsPage] = useState(1)
  const [aiAuditLogsLimit] = useState(10)

  const [aiSuspiciousUsers, setAiSuspiciousUsers] = useState<
    Array<{
      user_id: number
      username: string
      risk_flags: string[]
      rpm: number
      total_requests: number
      empty_rate: number
      failure_rate: number
      unique_ips: number
      rapid_switch_count: number
    }>
  >([])
  const [aiLoading, setAiLoading] = useState(false)
  const [aiScanning, setAiScanning] = useState(false)
  const [aiAssessing, setAiAssessing] = useState<number | null>(null)
  const [aiAssessResult, setAiAssessResult] = useState<{
    user_id: number
    username: string
    assessment: {
      should_ban: boolean
      risk_score: number
      confidence: number
      reason: string
      action: string
    }
  } | null>(null)

  const [aiConfigEdit, setAiConfigEdit] = useState({
    base_url: '',
    api_key: '',
    model: '',
    enabled: false,
    dry_run: true,
    scan_interval_minutes: 0,
  })
  const [aiModels, setAiModels] = useState<Array<{ id: string; owned_by: string }>>([])
  const [aiModelLoading, setAiModelLoading] = useState(false)
  const [aiTestResult, setAiTestResult] = useState<{
    success: boolean
    message: string
    latency_ms?: number
    model?: string
    test_message?: string
    response?: string
    usage?: { prompt_tokens: number; completion_tokens: number }
  } | null>(null)
  const [aiTesting, setAiTesting] = useState(false)
  const [aiSaving, setAiSaving] = useState(false)
  const [aiConfigExpanded, setAiConfigExpanded] = useState(false)
  const [isAiLogicModalOpen, setIsAiLogicModalOpen] = useState(false)
  const [showApiKey, setShowApiKey] = useState(false)
  const [selectedAuditLog, setSelectedAuditLog] = useState<AiAuditLogItem | null>(null)

  // 白名单管理状态
  const [whitelistModalOpen, setWhitelistModalOpen] = useState(false)
  const [whitelist, setWhitelist] = useState<
    Array<{
      user_id: number
      username: string
      display_name: string
      role: number
      is_admin: boolean
    }>
  >([])
  const [whitelistLoading, setWhitelistLoading] = useState(false)
  const [whitelistSearchQuery, setWhitelistSearchQuery] = useState('')
  const [whitelistSearchResults, setWhitelistSearchResults] = useState<
    Array<{
      user_id: number
      username: string
      display_name: string
      role: number
      is_admin: boolean
      in_whitelist: boolean
    }>
  >([])
  const [whitelistSearching, setWhitelistSearching] = useState(false)

  // 自定义提示词与高级配置弹窗状态
  const [promptDialogOpen, setPromptDialogOpen] = useState(false)
  const [promptContent, setPromptContent] = useState('')
  const [promptSaving, setPromptSaving] = useState(false)
  const [whitelistIpsInput, setWhitelistIpsInput] = useState('')
  const [blacklistIpsInput, setBlacklistIpsInput] = useState('')
  const [excludedModelsInput, setExcludedModelsInput] = useState<string[]>([])
  const [excludedGroupsInput, setExcludedGroupsInput] = useState<string[]>([])

  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchSystemScale = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/system/scale`, { headers: getAuthHeaders() })
      const res = await response.json()
      if (res.success && res.data?.settings) {
        const settings = res.data.settings
        const interval = settings.frontend_refresh_interval || 60
        setSystemScale(settings.description || '')

        const savedLeaderboard = localStorage.getItem(LEADERBOARD_REFRESH_KEY)
        const savedIp = localStorage.getItem(IP_REFRESH_KEY)

        if (!savedLeaderboard) {
          setRefreshInterval(interval)
          setCountdown(interval)
        }
        if (!savedIp) {
          setIpRefreshInterval(interval)
          setIpCountdown(interval)
        }
      }
    } catch (e) {
      console.error('Failed to fetch system scale:', e)
    }
  }, [apiUrl, getAuthHeaders])

  useEffect(() => {
    void fetchSystemScale()
  }, [])

  const handleRefreshIntervalChange = useCallback(
    (val: number) => {
      setRefreshInterval(val)
      setCountdown(val)
      if (val > 0) {
        localStorage.setItem(LEADERBOARD_REFRESH_KEY, val.toString())
        const label = val >= 60 ? `${val / 60} 分钟` : `${val} 秒`
        showToast('success', `排行榜自动刷新已设置为 ${label}`)
      } else {
        localStorage.removeItem(LEADERBOARD_REFRESH_KEY)
        showToast('info', '排行榜自动刷新已关闭')
      }
    },
    [showToast]
  )

  const handleIpRefreshIntervalChange = useCallback(
    (val: number) => {
      setIpRefreshInterval(val)
      setIpCountdown(val)
      if (val > 0) {
        localStorage.setItem(IP_REFRESH_KEY, val.toString())
        const label = val >= 60 ? `${val / 60} 分钟` : `${val} 秒`
        showToast('success', `IP 监控自动刷新已设置为 ${label}`)
      } else {
        localStorage.removeItem(IP_REFRESH_KEY)
        showToast('info', 'IP 监控自动刷新已关闭')
      }
    },
    [showToast]
  )

  const refreshIntervalRef = useRef(refreshInterval)
  useEffect(() => {
    refreshIntervalRef.current = refreshInterval
  }, [refreshInterval])

  const ipRefreshIntervalRef = useRef(ipRefreshInterval)
  useEffect(() => {
    ipRefreshIntervalRef.current = ipRefreshInterval
  }, [ipRefreshInterval])

  const fetchLeaderboards = useCallback(
    async (showSuccessToast = false, forceRefresh = false, singleWindow?: WindowKey) => {
      try {
        const windowsParam = singleWindow ? singleWindow : allWindows.join(',')
        const noCache = forceRefresh ? '&no_cache=true' : ''
        const response = await fetch(
          `${apiUrl}/api/risk/leaderboards?windows=${windowsParam}&limit=10&sort_by=${sortBy}${noCache}`,
          { headers: getAuthHeaders() }
        )
        const res = await response.json()
        if (res.success) {
          const windowsData = res.data?.windows || {}
          if (singleWindow) {
            setData((prev) => ({
              ...prev,
              [singleWindow]: windowsData[singleWindow] || [],
            }))
          } else {
            setData({
              '1h': windowsData['1h'] || [],
              '3h': windowsData['3h'] || [],
              '6h': windowsData['6h'] || [],
              '12h': windowsData['12h'] || [],
              '24h': windowsData['24h'] || [],
              '3d': windowsData['3d'] || [],
              '7d': windowsData['7d'] || [],
            })
          }
          setGeneratedAt(res.data?.generated_at || 0)
          setCountdown(refreshIntervalRef.current)
          if (showSuccessToast) showToast('success', '已刷新')
        } else {
          showToast('error', res.message || '获取排行榜失败')
        }
      } catch (e) {
        console.error('Failed to fetch leaderboards:', e)
        showToast('error', '获取排行榜失败')
      } finally {
        setLoading(false)
      }
    },
    [apiUrl, getAuthHeaders, showToast, allWindows, sortBy]
  )

  const fetchBanRecords = useCallback(
    async (page = 1, showSuccessToast = false) => {
      setRecordsLoading(true)
      try {
        const response = await fetch(
          `${apiUrl}/api/risk/ban-records?page=${page}&page_size=50`,
          { headers: getAuthHeaders() }
        )
        const res = await response.json()
        if (res.success) {
          setRecords(res.data?.items || [])
          setRecordsPage(res.data?.page || page)
          setRecordsTotalPages(res.data?.total_pages || 1)
          if (showSuccessToast) showToast('success', '已刷新')
        } else {
          showToast('error', res.message || '获取审计日志失败')
        }
      } catch (e) {
        console.error('Failed to fetch ban records:', e)
        showToast('error', '获取审计日志失败')
      } finally {
        setRecordsLoading(false)
      }
    },
    [apiUrl, getAuthHeaders, showToast]
  )

  const fetchBannedUsers = useCallback(
    async (page = 1, showSuccessToast = false, overrideSearch?: string) => {
      setBannedLoading(true)
      try {
        const q = overrideSearch !== undefined ? overrideSearch : bannedSearch
        const searchParam = q ? `&search=${encodeURIComponent(q)}` : ''
        const response = await fetch(
          `${apiUrl}/api/users/banned?page=${page}&page_size=50${searchParam}`,
          { headers: getAuthHeaders() }
        )
        const res = await response.json()
        if (res.success) {
          setBannedUsers(res.data?.items || [])
          setBannedPage(res.data?.page || page)
          setBannedTotalPages(res.data?.total_pages || 1)
          setBannedTotal(res.data?.total || 0)
          if (showSuccessToast) showToast('success', '已刷新')
        } else {
          showToast('error', res.message || '获取封禁列表失败')
        }
      } catch (e) {
        console.error('Failed to fetch banned users:', e)
        showToast('error', '获取封禁列表失败')
      } finally {
        setBannedLoading(false)
      }
    },
    [apiUrl, getAuthHeaders, showToast, bannedSearch]
  )

  const fetchIPStats = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/ip/stats`, { headers: getAuthHeaders() })
      const res = await response.json()
      if (res.success) {
        setIpStats(res.data)
      }
    } catch (e) {
      console.error('Failed to fetch IP stats:', e)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchIPData = useCallback(
    async (showSuccessToast = false, resetPage = false, forceRefresh = false) => {
      setIpLoading(true)
      if (resetPage) {
        setIpPage({ shared: 1, tokens: 1, users: 1 })
      }
      const noCache = forceRefresh ? '&no_cache=true' : ''
      try {
        const [statsRes, sharedRes, tokensRes, usersRes] = await Promise.all([
          fetch(`${apiUrl}/api/ip/stats`, { headers: getAuthHeaders() }),
          fetch(
            `${apiUrl}/api/ip/shared-ips?window=${ipWindow}&min_tokens=2&limit=200${noCache}`,
            { headers: getAuthHeaders() }
          ),
          fetch(
            `${apiUrl}/api/ip/multi-ip-tokens?window=${ipWindow}&min_ips=2&limit=200${noCache}`,
            { headers: getAuthHeaders() }
          ),
          fetch(
            `${apiUrl}/api/ip/multi-ip-users?window=${ipWindow}&min_ips=3&limit=200${noCache}`,
            { headers: getAuthHeaders() }
          ),
        ])

        const [stats, shared, tokens, users] = await Promise.all([
          statsRes.json(),
          sharedRes.json(),
          tokensRes.json(),
          usersRes.json(),
        ])

        if (stats.success) setIpStats(stats.data)
        if (shared.success) setSharedIps(shared.data?.items || [])
        if (tokens.success) setMultiIpTokens(tokens.data?.items || [])
        if (users.success) setMultiIpUsers(users.data?.items || [])

        if (showSuccessToast) showToast('success', '已刷新')
      } catch (e) {
        console.error('Failed to fetch IP data:', e)
        showToast('error', '获取 IP 数据失败')
      } finally {
        setIpLoading(false)
      }
    },
    [apiUrl, getAuthHeaders, ipWindow, showToast]
  )

  const fetchUserIps = useCallback(
    async (userId: number, windowKey: WindowKey) => {
      setUserIpsLoading(true)
      try {
        const response = await fetch(
          `${apiUrl}/api/ip/users/${userId}/ips?window=${windowKey}`,
          { headers: getAuthHeaders() }
        )
        const res = await response.json()
        if (res.success) {
          setUserIpsData(res.data?.items || [])
        } else {
          showToast('error', res.message || '获取用户 IP 列表失败')
        }
      } catch (e) {
        console.error('Failed to fetch user IPs:', e)
        showToast('error', '获取用户 IP 列表失败')
      } finally {
        setUserIpsLoading(false)
      }
    },
    [apiUrl, getAuthHeaders, showToast]
  )

  const fetchAiConfig = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/config`, { headers: getAuthHeaders() })
      const res = await response.json()
      if (res.success) {
        setAiConfig(res.data)
      }
    } catch (e) {
      console.error('Failed to fetch AI config:', e)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchExcludeOptions = useCallback(async () => {
    setExcludeConfigLoading(true)
    try {
      const [groupsRes, modelsRes] = await Promise.all([
        fetch(`${apiUrl}/api/ai-ban/available-groups`, { headers: getAuthHeaders() }),
        fetch(`${apiUrl}/api/ai-ban/available-models-for-exclude`, {
          headers: getAuthHeaders(),
        }),
      ])
      const groupsData = await groupsRes.json()
      const modelsData = await modelsRes.json()
      if (groupsData.success) {
        setAvailableGroups(groupsData.data?.items || [])
      }
      if (modelsData.success) {
        setAvailableModelsForExclude(modelsData.data?.items || [])
      }
    } catch (e) {
      console.error('Failed to fetch exclude options:', e)
    } finally {
      setExcludeConfigLoading(false)
    }
  }, [apiUrl, getAuthHeaders])

  const fetchWhitelist = useCallback(async () => {
    setWhitelistLoading(true)
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/whitelist`, {
        headers: getAuthHeaders(),
      })
      const res = await response.json()
      if (res.success) {
        setWhitelist(res.data?.items || [])
      }
    } catch (e) {
      console.error('Failed to fetch whitelist:', e)
    } finally {
      setWhitelistLoading(false)
    }
  }, [apiUrl, getAuthHeaders])

  const searchWhitelistUser = async (query: string) => {
    if (!query.trim()) {
      setWhitelistSearchResults([])
      return
    }
    setWhitelistSearching(true)
    try {
      const response = await fetch(
        `${apiUrl}/api/ai-ban/whitelist/search?q=${encodeURIComponent(query)}`,
        { headers: getAuthHeaders() }
      )
      const res = await response.json()
      if (res.success) {
        setWhitelistSearchResults(res.data || [])
      }
    } catch (e) {
      console.error('Failed to search user:', e)
    } finally {
      setWhitelistSearching(false)
    }
  }

  const addToWhitelist = async (userId: number) => {
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/whitelist/add`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ user_id: userId }),
      })
      const res = await response.json()
      if (res.success) {
        showToast('success', '已添加到白名单')
        void fetchWhitelist()
        void fetchAiConfig()
        setWhitelistSearchResults((prev) =>
          prev.map((u) => (u.user_id === userId ? { ...u, in_whitelist: true } : u))
        )
      } else {
        showToast('error', res.message || '添加失败')
      }
    } catch (e) {
      console.error('Failed to add to whitelist:', e)
      showToast('error', '添加失败')
    }
  }

  const removeFromWhitelist = async (userId: number) => {
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/whitelist/remove`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ user_id: userId }),
      })
      const res = await response.json()
      if (res.success) {
        showToast('success', '已从白名单移除')
        void fetchWhitelist()
        void fetchAiConfig()
        setWhitelistSearchResults((prev) =>
          prev.map((u) => (u.user_id === userId ? { ...u, in_whitelist: false } : u))
        )
      } else {
        showToast('error', res.message || '移除失败')
      }
    } catch (e) {
      console.error('Failed to remove from whitelist:', e)
      showToast('error', '移除失败')
    }
  }

  const fetchAiAuditLogs = useCallback(
    async (showSuccessToast = false, page = 1) => {
      setAiAuditLogsLoading(true)
      try {
        const offset = (page - 1) * aiAuditLogsLimit
        const response = await fetch(
          `${apiUrl}/api/ai-ban/audit-logs?limit=${aiAuditLogsLimit}&offset=${offset}`,
          { headers: getAuthHeaders() }
        )
        const res = await response.json()
        if (res.success) {
          setAiAuditLogs(res.data?.items || [])
          setAiAuditLogsTotal(res.data?.total || 0)
          if (showSuccessToast) showToast('success', '已刷新')
        }
      } catch (e) {
        console.error('Failed to fetch AI audit logs:', e)
      } finally {
        setAiAuditLogsLoading(false)
      }
    },
    [apiUrl, getAuthHeaders, showToast, aiAuditLogsLimit]
  )

  useEffect(() => {
    if (view === 'ai_ban') {
      void fetchAiAuditLogs(false, aiAuditLogsPage)
    }
  }, [aiAuditLogsPage, view, fetchAiAuditLogs])

  const handleClearAuditLogs = async () => {
    setConfirmDialog({
      open: true,
      title: '清空审查记录',
      description: '确定要清空所有 AI 审查记录吗？此操作不可恢复。',
      confirmText: '清空记录',
      variant: 'destructive',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }))
        try {
          const response = await fetch(`${apiUrl}/api/ai-ban/audit-logs`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
          })
          const res = await response.json()
          if (res.success) {
            showToast('success', res.message || '已清空记录')
            void fetchAiAuditLogs(false, 1)
            setAiAuditLogsPage(1)
          } else {
            showToast('error', res.message || '清空失败')
          }
        } catch (e) {
          console.error('Failed to clear audit logs:', e)
          showToast('error', '清空失败')
        }
      },
    })
  }

  const handleResetApiHealth = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/reset-api-health`, {
        method: 'POST',
        headers: getAuthHeaders(),
      })
      const res = await response.json()
      if (res.success) {
        setAiConfig(res.data)
        showToast('success', 'API 健康状态已重置')
      } else {
        showToast('error', res.message || '重置失败')
      }
    } catch (e) {
      console.error('Failed to reset API health:', e)
      showToast('error', '重置失败')
    }
  }

  const fetchAiSuspiciousUsers = useCallback(
    async (showSuccessToast = false) => {
      setAiLoading(true)
      try {
        const response = await fetch(
          `${apiUrl}/api/ai-ban/suspicious-users?window=1h&limit=20`,
          { headers: getAuthHeaders() }
        )
        const res = await response.json()
        if (res.success) {
          setAiSuspiciousUsers(res.data?.items || [])
          if (showSuccessToast) showToast('success', '已刷新')
        } else {
          showToast('error', res.message || '获取可疑用户失败')
        }
      } catch (e) {
        console.error('Failed to fetch suspicious users:', e)
        showToast('error', '获取可疑用户失败')
      } finally {
        setAiLoading(false)
      }
    },
    [apiUrl, getAuthHeaders, showToast]
  )

  const handleAiAssess = async (userId: number) => {
    setAiAssessing(userId)
    setAiAssessResult(null)
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/assess`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ user_id: userId, window: '1h' }),
      })
      const res = await response.json()
      if (res.success) {
        setAiAssessResult(res.data)
        showToast('success', 'AI 评估完成')
      } else {
        showToast('error', res.message || 'AI 评估失败')
      }
    } catch (e) {
      console.error('Failed to assess user:', e)
      showToast('error', 'AI 评估失败')
    } finally {
      setAiAssessing(null)
    }
  }

  const handleAiScan = async () => {
    setAiScanning(true)
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/scan?window=1h&limit=10`, {
        method: 'POST',
        headers: getAuthHeaders(),
      })
      const res = await response.json()
      if (res.success) {
        const stats = res.data?.stats || {}
        showToast(
          'success',
          `扫描完成: 处理 ${stats.total_processed || 0} 人, 封禁 ${stats.banned || 0} 人, 告警 ${stats.warned || 0} 人`
        )
        void fetchAiSuspiciousUsers()
        void fetchAiAuditLogs(false, 1)
        void fetchBanRecords(1)
      } else {
        showToast('error', res.message || '扫描失败')
      }
    } catch (e) {
      console.error('Failed to run AI scan:', e)
      showToast('error', '扫描失败')
    } finally {
      setAiScanning(false)
    }
  }

  const handleFetchModels = async (forceRefresh = false) => {
    const hasApiKey = aiConfigEdit.api_key || aiConfig?.has_api_key
    if (!aiConfigEdit.base_url || !hasApiKey) {
      showToast('error', '请先填写 API 地址和 API Key')
      return
    }
    setAiModelLoading(true)
    if (forceRefresh) {
      setAiModels([])
    }
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/models`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          base_url: aiConfigEdit.base_url,
          api_key: aiConfigEdit.api_key || undefined,
          force_refresh: forceRefresh,
        }),
      })
      const res = await response.json()
      if (res.success) {
        setAiModels(res.models || [])
        showToast('success', res.message)
      } else {
        showToast('error', res.message || '获取模型列表失败')
      }
    } catch (e) {
      console.error('Failed to fetch models:', e)
      showToast('error', '获取模型列表失败')
    } finally {
      setAiModelLoading(false)
    }
  }

  const handleTestModel = async () => {
    const hasApiKey = aiConfigEdit.api_key || aiConfig?.has_api_key
    if (!aiConfigEdit.base_url || !hasApiKey || !aiConfigEdit.model) {
      showToast('error', '请先填写完整配置并选择模型')
      return
    }
    setAiTesting(true)
    setAiTestResult(null)
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/test-model`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          base_url: aiConfigEdit.base_url,
          api_key: aiConfigEdit.api_key || undefined,
          model: aiConfigEdit.model,
        }),
      })
      const res = await response.json()
      setAiTestResult(res)
      if (res.success) {
        showToast('success', `连接成功，延迟 ${res.latency_ms}ms`)
      } else {
        showToast('error', res.message || '测试失败')
      }

      setTimeout(() => {
        setAiTestResult(null)
      }, 8000)
    } catch (e) {
      console.error('Failed to test model:', e)
      showToast('error', '测试失败')
    } finally {
      setAiTesting(false)
    }
  }

  const handleSaveAiConfig = async () => {
    setAiSaving(true)
    try {
      const response = await fetch(`${apiUrl}/api/ai-ban/config`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          base_url: aiConfigEdit.base_url || undefined,
          api_key: aiConfigEdit.api_key || undefined,
          model: aiConfigEdit.model || undefined,
          enabled: aiConfigEdit.enabled,
          dry_run: aiConfigEdit.dry_run,
          scan_interval_minutes: aiConfigEdit.scan_interval_minutes,
        }),
      })
      const res = await response.json()
      if (res.success) {
        showToast('success', '配置已保存')
        setAiConfig(res.data)
      } else {
        showToast('error', res.message || '保存失败')
      }
    } catch (e) {
      console.error('Failed to save config:', e)
      showToast('error', '保存配置失败')
    } finally {
      setAiSaving(false)
    }
  }

  const handleOpenPromptDialog = () => {
    setPromptContent(aiConfig?.custom_prompt || aiConfig?.default_prompt || '')
    setWhitelistIpsInput((aiConfig?.whitelist_ips || []).join('\n'))
    setBlacklistIpsInput((aiConfig?.blacklist_ips || []).join('\n'))
    setExcludedModelsInput(aiConfig?.excluded_models || [])
    setExcludedGroupsInput(aiConfig?.excluded_groups || [])
    void fetchExcludeOptions()
    setPromptDialogOpen(true)
  }

  const handleSavePrompt = async () => {
    setPromptSaving(true)
    try {
      const whitelistIps = whitelistIpsInput
        .split('\n')
        .map((ip) => ip.trim())
        .filter(Boolean)
      const blacklistIps = blacklistIpsInput
        .split('\n')
        .map((ip) => ip.trim())
        .filter(Boolean)

      const response = await fetch(`${apiUrl}/api/ai-ban/config`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          custom_prompt: promptContent,
          whitelist_ips: whitelistIps,
          blacklist_ips: blacklistIps,
          excluded_models: excludedModelsInput,
          excluded_groups: excludedGroupsInput,
        }),
      })
      const res = await response.json()
      if (res.success) {
        showToast('success', '高级配置已保存')
        setAiConfig(res.data)
        setPromptDialogOpen(false)
      } else {
        showToast('error', res.detail || res.message || '保存失败')
      }
    } catch (e) {
      console.error('Failed to save prompt:', e)
      showToast('error', '保存配置失败')
    } finally {
      setPromptSaving(false)
    }
  }

  const handleResetPrompt = () => {
    setPromptContent(aiConfig?.default_prompt || '')
  }

  useEffect(() => {
    if (aiConfig && aiConfigExpanded) {
      setAiConfigEdit({
        base_url: aiConfig.base_url || '',
        api_key: '',
        model: aiConfig.model || '',
        enabled: aiConfig.enabled,
        dry_run: aiConfig.dry_run,
        scan_interval_minutes: aiConfig.scan_interval_minutes || 0,
      })
    }
  }, [aiConfig, aiConfigExpanded])

  useEffect(() => {
    if (aiConfig?.base_url && aiConfig?.has_api_key && aiModels.length === 0) {
      const fetchModelsFromCache = async () => {
        try {
          const response = await fetch(`${apiUrl}/api/ai-ban/models`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
              base_url: aiConfig.base_url,
              force_refresh: false,
            }),
          })
          const res = await response.json()
          if (res.success) {
            setAiModels(res.models || [])
          }
        } catch (e) {
          console.error('Failed to fetch models from cache:', e)
        }
      }
      void fetchModelsFromCache()
    }
  }, [aiConfig?.base_url, aiConfig?.has_api_key, apiUrl, getAuthHeaders])

  const openUserIpsDialog = (userId: number, username: string) => {
    setSelectedUserForIps({ id: userId, username })
    setUserIpsDialogOpen(true)
    void fetchUserIps(userId, ipWindow)
  }

  const handleEnableAllIPRecording = async () => {
    setEnableAllLoading(true)
    try {
      const response = await fetch(`${apiUrl}/api/ip/enable-all`, {
        method: 'POST',
        headers: getAuthHeaders(),
      })
      const res = await response.json()
      if (res.success) {
        showToast('success', res.message || '已开启所有用户 IP 记录')
        setEnableAllDialogOpen(false)
        void fetchIPStats()
      } else {
        showToast('error', res.message || '操作失败')
      }
    } catch (e) {
      console.error('Failed to enable all IP recording:', e)
      showToast('error', '操作失败')
    } finally {
      setEnableAllLoading(false)
    }
  }

  const handleDisableToken = async (tokenId: number, tokenName: string) => {
    setConfirmDialog({
      open: true,
      title: '禁用 API 令牌',
      description: `确定要立即禁用令牌 "${tokenName}" 吗？`,
      confirmText: '确认禁用',
      variant: 'destructive',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }))
        try {
          const response = await fetch(`${apiUrl}/api/users/tokens/${tokenId}/disable`, {
            method: 'POST',
            headers: getAuthHeaders(),
            body: JSON.stringify({
              reason: 'IP 监控检测到多 IP 使用',
              context: { source: 'ip_monitoring' },
            }),
          })
          const res = await response.json()
          if (res.success) {
            showToast('success', res.message || '令牌已禁用')
            void fetchIPData()
          } else {
            showToast('error', res.message || '禁用失败')
          }
        } catch (e) {
          console.error('Failed to disable token:', e)
          showToast('error', '禁用令牌失败')
        }
      },
    })
  }

  const openUserDialog = (item: LeaderboardItem, windowKey: WindowKey, endTime?: number) => {
    setSelected({ item, window: windowKey, endTime })
    setDialogOpen(true)
  }

  const openUserAnalysisFromIP = (userId: number, username: string) => {
    const mockItem: LeaderboardItem = {
      user_id: userId,
      username,
      user_status: 1,
      request_count: 0,
      failure_requests: 0,
      failure_rate: 0,
      quota_used: 0,
      prompt_tokens: 0,
      completion_tokens: 0,
      unique_ips: 0,
    }
    openUserDialog(mockItem, ipWindow)
  }

  const handleQuickBanUser = (userId: number, username: string) => {
    openUserAnalysisFromIP(userId, username)
  }

  useEffect(() => {
    const subPath = PATH_VIEW_MAP[view] || ''
    const newPath = subPath ? `/risk/${subPath}` : '/risk'
    if (window.location.pathname !== newPath) {
      window.history.pushState(null, '', newPath)
    }
  }, [view])

  useEffect(() => {
    const handlePopState = () => {
      setView(getInitialView())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const fetchFunctionsRef = useRef({
    fetchLeaderboards,
    fetchBanRecords,
    fetchBannedUsers,
    fetchIPData,
    fetchAiConfig,
    fetchAiSuspiciousUsers,
    fetchAiAuditLogs,
  })

  useEffect(() => {
    fetchFunctionsRef.current = {
      fetchLeaderboards,
      fetchBanRecords,
      fetchBannedUsers,
      fetchIPData,
      fetchAiConfig,
      fetchAiSuspiciousUsers,
      fetchAiAuditLogs,
    }
  })

  useEffect(() => {
    const fns = fetchFunctionsRef.current
    if (view === 'leaderboards') void fns.fetchLeaderboards()
    if (view === 'banned_list') void fns.fetchBannedUsers(1)
    if (view === 'audit_logs') void fns.fetchBanRecords(1)
    if (view === 'ip_monitoring') void fns.fetchIPData(false, true)
    if (view === 'ai_ban') {
      void fns.fetchAiConfig()
      void fns.fetchAiSuspiciousUsers()
      void fns.fetchAiAuditLogs()
    }
  }, [view])

  const sortByRef = useRef(sortBy)
  useEffect(() => {
    if (sortByRef.current === sortBy) return
    sortByRef.current = sortBy
    if (view === 'leaderboards') {
      void fetchFunctionsRef.current.fetchLeaderboards()
    }
  }, [sortBy, view])

  useEffect(() => {
    if (view === 'ip_monitoring') {
      void fetchFunctionsRef.current.fetchIPData(false, true)
    }
  }, [ipWindow, view])

  useEffect(() => {
    if (view !== 'leaderboards' || refreshInterval === 0) return
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          void fetchFunctionsRef.current.fetchLeaderboards()
          return refreshIntervalRef.current
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [view, refreshInterval])

  useEffect(() => {
    if (view !== 'ip_monitoring' || ipRefreshInterval === 0) return
    const interval = setInterval(() => {
      setIpCountdown((prev) => {
        if (prev <= 1) {
          void fetchFunctionsRef.current.fetchIPData(false, false)
          return ipRefreshIntervalRef.current
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [view, ipRefreshInterval])

  const handleRefresh = async (windowKey?: WindowKey) => {
    setRefreshing(windowKey || 'all')
    await fetchLeaderboards(true, true, windowKey)
    setRefreshing(null)
  }

  const handleRefreshRecords = async () => {
    setRecordsRefreshing(true)
    await fetchBanRecords(recordsPage, true)
    setRecordsRefreshing(false)
  }

  const handleRefreshIP = async () => {
    setIpRefreshing((prev) => ({ ...prev, all: true }))
    await fetchIPData(true, false, true)
    setIpRefreshing((prev) => ({ ...prev, all: false }))
  }

  const handleRefreshSharedIps = async () => {
    setIpRefreshing((prev) => ({ ...prev, shared: true }))
    try {
      const response = await fetch(
        `${apiUrl}/api/ip/shared-ips?window=${ipWindow}&min_tokens=2&limit=200&no_cache=true`,
        { headers: getAuthHeaders() }
      )
      const res = await response.json()
      if (res.success) {
        setSharedIps(res.data?.items || [])
        showToast('success', '已刷新')
      }
    } catch {
      showToast('error', '刷新失败')
    } finally {
      setIpRefreshing((prev) => ({ ...prev, shared: false }))
    }
  }

  const handleRefreshMultiIpTokens = async () => {
    setIpRefreshing((prev) => ({ ...prev, tokens: true }))
    try {
      const response = await fetch(
        `${apiUrl}/api/ip/multi-ip-tokens?window=${ipWindow}&min_ips=2&limit=200&no_cache=true`,
        { headers: getAuthHeaders() }
      )
      const res = await response.json()
      if (res.success) {
        setMultiIpTokens(res.data?.items || [])
        showToast('success', '已刷新')
      }
    } catch {
      showToast('error', '刷新失败')
    } finally {
      setIpRefreshing((prev) => ({ ...prev, tokens: false }))
    }
  }

  const handleRefreshMultiIpUsers = async () => {
    setIpRefreshing((prev) => ({ ...prev, users: true }))
    try {
      const response = await fetch(
        `${apiUrl}/api/ip/multi-ip-users?window=${ipWindow}&min_ips=3&limit=200&no_cache=true`,
        { headers: getAuthHeaders() }
      )
      const res = await response.json()
      if (res.success) {
        setMultiIpUsers(res.data?.items || [])
        showToast('success', '已刷新')
      }
    } catch {
      showToast('error', '刷新失败')
    } finally {
      setIpRefreshing((prev) => ({ ...prev, users: false }))
    }
  }

  const toggleSharedIpExpand = (ip: string) => {
    setExpandedSharedIps((prev) => {
      const next = new Set(prev)
      if (next.has(ip)) next.delete(ip)
      else next.add(ip)
      return next
    })
  }

  const toggleTokenExpand = (tokenId: number) => {
    setExpandedTokens((prev) => {
      const next = new Set(prev)
      if (next.has(tokenId)) next.delete(tokenId)
      else next.add(tokenId)
      return next
    })
  }

  const metricLabel = SORT_LABELS[sortBy]

  const renderMetric = (item: LeaderboardItem) => {
    if (sortBy === 'quota') return formatQuota(item.quota_used)
    if (sortBy === 'failure_rate') return `${(item.failure_rate * 100).toFixed(2)}%`
    return formatNumber(item.request_count)
  }

  const filteredAuditRecords = useMemo(() => {
    const q = auditSearch.trim().toLowerCase()
    return records.filter((r) => {
      if (auditActionFilter !== 'all' && r.action !== auditActionFilter) return false
      if (!q) return true
      return (
        r.username?.toLowerCase().includes(q) ||
        String(r.user_id).includes(q) ||
        r.reason?.toLowerCase().includes(q) ||
        r.operator?.toLowerCase().includes(q) ||
        r.context?.token_name?.toLowerCase().includes(q)
      )
    })
  }, [records, auditActionFilter, auditSearch])

  const renderLeaderboardRows = (items: LeaderboardItem[], windowKey: WindowKey, showFailureRate = false) => {
    if (loading) {
      return (
        <div className="p-3.5 space-y-2.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )
    }

    if (!items?.length) {
      return (
        <EmptyState
          icon={ShieldCheck}
          title="当前窗口无上榜记录"
          description="所选时段内暂无产生有效请求的活跃账号"
          className="py-10 border-none rounded-none bg-transparent"
        />
      )
    }

    return (
      <div className="divide-y divide-border/70">
        {items.slice(0, 10).map((item, idx) => {
          const name = item.username || `用户 #${item.user_id}`
          const isBanned = item.user_status === 2
          return (
            <div
              key={`${windowKey}-${item.user_id}`}
              className={cn(
                'flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors group',
                isBanned && 'opacity-60 bg-muted/15'
              )}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span
                  className={cn(
                    'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-mono font-semibold tabular-nums border',
                    idx === 0
                      ? 'bg-foreground text-background border-foreground'
                      : 'bg-muted/70 text-muted-foreground border-border'
                  )}
                >
                  {idx + 1}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openUserDialog(item, windowKey)}
                      className="text-xs sm:text-sm font-medium text-foreground hover:text-primary transition-colors truncate max-w-[160px] text-left"
                      title="打开用户风控画像"
                    >
                      {name}
                    </button>
                    {isBanned && (
                      <Badge variant="destructive" className="h-4 px-1.5 py-0 text-[10px]">
                        已封禁
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-muted-foreground mt-0.5 flex items-center gap-2 tabular-nums">
                    <span>#{item.user_id}</span>
                    <span>·</span>
                    <span className={cn(item.unique_ips >= 5 && 'text-amber-600 dark:text-amber-400')}>
                      {item.unique_ips} IP
                    </span>
                    {(showFailureRate || item.failure_rate > 0.2) && (
                      <>
                        <span>·</span>
                        <span
                          className={cn(
                            item.failure_rate >= 0.3 && 'text-red-600 dark:text-red-400'
                          )}
                        >
                          失败 {(item.failure_rate * 100).toFixed(1)}%
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <div className="text-right">
                  <div
                    className={cn(
                      'text-sm font-semibold tabular-nums tracking-tight',
                      sortBy === 'quota'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : sortBy === 'failure_rate' && item.failure_rate >= 0.3
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-foreground'
                    )}
                  >
                    {renderMetric(item)}
                  </div>
                  <div className="text-[10px] text-muted-foreground">{metricLabel}</div>
                </div>

                <Button
                  type="button"
                  variant={isBanned ? 'outline' : 'ghost'}
                  size="icon"
                  className={cn(
                    'h-7 w-7 transition-opacity',
                    isBanned
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-600 hover:bg-red-500/10'
                  )}
                  onClick={() => openUserDialog(item, windowKey)}
                  title={isBanned ? '查看 / 解除封禁' : '风控画像 / 封禁'}
                >
                  {isBanned ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <ShieldBan className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ── Page Header ── */}
      <PageHeader
        title="风控中心"
        description="实时追踪多时间窗高频账号、跨用户 IP 碰撞、封禁名录审计与 AI 智能巡检"
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="success" className="text-[11px] font-normal gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {view === 'leaderboards'
                ? '实时排行'
                : view === 'ip_monitoring'
                  ? 'IP 关联监控'
                  : view === 'banned_list'
                    ? '封禁策略生效'
                    : view === 'ai_ban'
                      ? aiConfig?.enabled
                        ? 'AI 巡检在线'
                        : 'AI 巡检待机'
                      : '审计在线'}
            </Badge>
            {systemScale && (
              <Badge variant="secondary" className="text-[11px] font-normal hidden sm:inline-flex">
                {systemScale}
              </Badge>
            )}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {view === 'leaderboards' && (
              <>
                {/* Segmented Sort Switch */}
                <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
                  {(['requests', 'quota', 'failure_rate'] as SortKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSortBy(key)}
                      className={cn(
                        'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                        sortBy === key
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {SORT_LABELS[key]}
                    </button>
                  ))}
                </div>

                {/* Auto Refresh Dropdown */}
                <div className="relative" ref={dropdownRef}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowIntervalDropdown((v) => !v)}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Timer className="h-3.5 w-3.5 text-muted-foreground" />
                    {refreshInterval > 0 ? (
                      <span className="font-mono tabular-nums text-foreground">
                        {formatCountdown(countdown)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">自动刷新</span>
                    )}
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                  </Button>

                  {showIntervalDropdown && (
                    <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-border bg-popover shadow-lg z-40 py-1">
                      <div className="px-2.5 py-1 text-[11px] text-muted-foreground border-b border-border">
                        排行榜刷新频率
                      </div>
                      {[0, 10, 30, 60, 120, 300, 600].map((interval) => (
                        <button
                          key={interval}
                          type="button"
                          onClick={() => {
                            handleRefreshIntervalChange(interval)
                            setShowIntervalDropdown(false)
                          }}
                          className={cn(
                            'w-full text-left px-2.5 py-1.5 text-xs hover:bg-accent transition-colors flex items-center justify-between',
                            refreshInterval === interval &&
                              'font-semibold text-foreground bg-accent/60'
                          )}
                        >
                          <span>{getIntervalLabel(interval)}</span>
                          {refreshInterval === interval && (
                            <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleRefresh()}
                  disabled={refreshing !== null}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RefreshCw
                    className={cn('h-3.5 w-3.5', refreshing === 'all' && 'animate-spin')}
                  />
                  刷新全部
                </Button>
              </>
            )}

            {view === 'ip_monitoring' && (
              <>
                {/* Segmented IP Window Switch */}
                <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
                  {allWindows.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setIpWindow(w)}
                      className={cn(
                        'px-2 h-7 text-xs font-medium rounded transition-colors',
                        ipWindow === w
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {WINDOW_SHORT_LABELS[w]}
                    </button>
                  ))}
                </div>

                <div className="relative" ref={dropdownRef}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowIntervalDropdown((v) => !v)}
                    className="h-8 gap-1.5 text-xs"
                  >
                    <Timer className="h-3.5 w-3.5 text-muted-foreground" />
                    {ipRefreshInterval > 0 ? (
                      <span className="font-mono tabular-nums text-foreground">
                        {formatCountdown(ipCountdown)}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">自动刷新</span>
                    )}
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                  </Button>

                  {showIntervalDropdown && (
                    <div className="absolute right-0 mt-1.5 w-44 rounded-lg border border-border bg-popover shadow-lg z-40 py-1">
                      <div className="px-2.5 py-1 text-[11px] text-muted-foreground border-b border-border">
                        IP 监控刷新频率
                      </div>
                      {[0, 30, 60, 120, 300, 600].map((interval) => (
                        <button
                          key={interval}
                          type="button"
                          onClick={() => {
                            handleIpRefreshIntervalChange(interval)
                            setShowIntervalDropdown(false)
                          }}
                          className={cn(
                            'w-full text-left px-2.5 py-1.5 text-xs hover:bg-accent transition-colors flex items-center justify-between',
                            ipRefreshInterval === interval &&
                              'font-semibold text-foreground bg-accent/60'
                          )}
                        >
                          <span>{getIntervalLabel(interval)}</span>
                          {ipRefreshInterval === interval && (
                            <span className="h-1.5 w-1.5 rounded-full bg-foreground" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleRefreshIP()}
                  disabled={ipRefreshing.all}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', ipRefreshing.all && 'animate-spin')} />
                  全部刷新
                </Button>
              </>
            )}

            {view === 'banned_list' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void fetchBannedUsers(bannedPage, true)}
                disabled={bannedLoading}
                className="h-8 gap-1.5 text-xs"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', bannedLoading && 'animate-spin')} />
                刷新列表
              </Button>
            )}

            {view === 'audit_logs' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleRefreshRecords()}
                disabled={recordsRefreshing || recordsLoading}
                className="h-8 gap-1.5 text-xs"
              >
                <RefreshCw
                  className={cn(
                    'h-3.5 w-3.5',
                    (recordsRefreshing || recordsLoading) && 'animate-spin'
                  )}
                />
                刷新日志
              </Button>
            )}

            {view === 'ai_ban' && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setWhitelistModalOpen(true)
                    void fetchWhitelist()
                  }}
                  className="h-8 gap-1.5 text-xs"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  白名单
                  <span className="font-mono tabular-nums text-muted-foreground">
                    ({aiConfig?.whitelist_count || 0})
                  </span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void fetchAiSuspiciousUsers(true)}
                  disabled={aiLoading}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RefreshCw className={cn('h-3.5 w-3.5', aiLoading && 'animate-spin')} />
                  刷新候选
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleAiScan()}
                  disabled={!aiConfig?.enabled || aiScanning}
                  className="h-8 gap-1.5 text-xs"
                >
                  {aiScanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Cpu className="h-3.5 w-3.5" />
                  )}
                  执行 AI 扫描
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* ── Segmented Domain Sub-Navigation ── */}
      <div className="overflow-x-auto custom-scrollbar pb-0.5">
        <div className="inline-flex h-9 items-center rounded-lg border border-border bg-muted/60 p-0.5 text-muted-foreground">
          {riskTabs.map(({ id, label, icon: Icon }) => {
            const active = view === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 1: LEADERBOARDS (实时排行)
      ════════════════════════════════════════════════════════════════════════ */}
      {view === 'leaderboards' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {windows.map((w) => (
              <Card key={w} className="overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-row items-center justify-between space-y-0">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Activity className="h-3.5 w-3.5 text-muted-foreground" />
                    {WINDOW_LABELS[w]} Top 10
                  </CardTitle>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => void handleRefresh(w)}
                    disabled={refreshing !== null}
                    title="穿透缓存刷新此窗口"
                  >
                    <RefreshCw
                      className={cn(
                        'h-3.5 w-3.5',
                        (refreshing === w || refreshing === 'all') && 'animate-spin'
                      )}
                    />
                  </Button>
                </CardHeader>
                <CardContent className="p-0">{renderLeaderboardRows(data[w], w)}</CardContent>
              </Card>
            ))}
          </div>

          {/* Extended Window Leaderboard (24h / 3d / 7d) */}
          <Card className="overflow-hidden">
            <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-col sm:flex-row sm:items-center justify-between gap-2 space-y-0">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-muted-foreground" />
                  长周期聚合排行 · {WINDOW_LABELS[selectedWindow]}
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  适合排查跨日慢速爬虫、长期共享账号与持续高失败率异常调用
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5 h-7">
                  {extendedWindows.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setSelectedWindow(w)}
                      className={cn(
                        'px-2.5 h-6 text-xs font-medium rounded transition-colors',
                        selectedWindow === w
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {WINDOW_SHORT_LABELS[w]}
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  onClick={() => void handleRefresh(selectedWindow)}
                  disabled={refreshing !== null}
                  title="刷新此窗口"
                >
                  <RefreshCw
                    className={cn(
                      'h-3.5 w-3.5',
                      (refreshing === selectedWindow || refreshing === 'all') && 'animate-spin'
                    )}
                  />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {renderLeaderboardRows(data[selectedWindow], selectedWindow, true)}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 2: IP MONITORING (IP 监控)
      ════════════════════════════════════════════════════════════════════════ */}
      {view === 'ip_monitoring' && (
        <div className="space-y-4">
          {/* 4 Bento KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="hover:border-border/90 transition-colors">
              <CardContent className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-foreground truncate">
                    IP 记录覆盖率
                  </p>
                  {ipStats && ipStats.enabled_percentage < 100 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setEnableAllDialogOpen(true)}
                    >
                      一键全开
                    </Button>
                  ) : (
                    <div className="h-7 w-7 rounded-md border border-emerald-500/15 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Globe className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>
                <div className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {(ipStats?.enabled_percentage ?? 0).toFixed(1)}%
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground truncate tabular-nums">
                  {formatNumber(ipStats?.enabled_count || 0)} /{' '}
                  {formatNumber(ipStats?.total_users || 0)} 用户已开启
                </p>
              </CardContent>
            </Card>

            <StatCard
              title="24h 活跃独立 IP"
              value={ipStats?.unique_ips_24h || 0}
              subValue="全平台公网出口总数"
              icon={Activity}
              color="emerald"
            />
            <StatCard
              title="多令牌共用 IP"
              value={sharedIps.length}
              subValue={`${WINDOW_LABELS[ipWindow]}疑似同源多号`}
              icon={AlertTriangle}
              color={sharedIps.length > 0 ? 'amber' : 'gray'}
            />
            <StatCard
              title="单令牌多 IP"
              value={multiIpTokens.length}
              subValue={`${WINDOW_LABELS[ipWindow]}疑似密钥泄露/池化`}
              icon={ShieldBan}
              color={multiIpTokens.length > 0 ? 'red' : 'gray'}
            />
          </div>

          {ipLoading ? (
            <div className="space-y-4">
              <TableSkeleton rows={5} columns={5} />
              <TableSkeleton rows={5} columns={5} />
            </div>
          ) : (
            <>
              {/* Section 1: Shared IPs (Multi-Token Same IP) */}
              <Card className="overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-row items-center justify-between space-y-0">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <CardTitle className="text-sm font-semibold">
                      多令牌共用 IP（同出口关联排查）
                    </CardTitle>
                    <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                      {sharedIps.length}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => void handleRefreshSharedIps()}
                    disabled={ipRefreshing.shared}
                    title="刷新共用 IP"
                  >
                    <RefreshCw
                      className={cn('h-3.5 w-3.5', ipRefreshing.shared && 'animate-spin')}
                    />
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  {sharedIps.length > 0 ? (
                    <>
                      <div className="divide-y divide-border/70">
                        {sharedIps
                          .slice((ipPage.shared - 1) * ipPageSize, ipPage.shared * ipPageSize)
                          .map((item) => {
                            const expanded = expandedSharedIps.has(item.ip)
                            return (
                              <div key={item.ip} className="px-4 py-3 hover:bg-muted/30 transition-colors">
                                <div
                                  className="flex items-center justify-between gap-3 cursor-pointer"
                                  onClick={() => toggleSharedIpExpand(item.ip)}
                                >
                                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                                    <code className="text-xs font-mono font-medium bg-muted/70 px-2 py-0.5 rounded border border-border text-foreground">
                                      {item.ip}
                                    </code>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        inspectIP(item.ip)
                                      }}
                                      className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                                      title="在右侧抽屉速览该 IP"
                                    >
                                      <span>速览</span>
                                      <ArrowUpRight className="h-3 w-3" />
                                    </button>
                                    {isCloudflareIp(item.ip) && (
                                      <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                                        CF
                                      </Badge>
                                    )}
                                    <Badge
                                      variant="outline"
                                      className="text-[11px] font-normal tabular-nums"
                                    >
                                      {item.token_count} 令牌
                                    </Badge>
                                    <Badge
                                      variant={item.user_count > 1 ? 'warning' : 'outline'}
                                      className="text-[11px] font-normal tabular-nums"
                                    >
                                      {item.user_count} 用户
                                    </Badge>
                                  </div>

                                  <div className="flex items-center gap-2.5 shrink-0">
                                    <div className="text-right">
                                      <div className="text-sm font-semibold font-mono tabular-nums text-foreground">
                                        {formatNumber(item.request_count)}
                                      </div>
                                      <div className="text-[10px] text-muted-foreground">请求</div>
                                    </div>
                                    <ChevronDown
                                      className={cn(
                                        'h-4 w-4 text-muted-foreground transition-transform duration-200',
                                        expanded && 'rotate-180'
                                      )}
                                    />
                                  </div>
                                </div>

                                {expanded && (
                                  <div className="mt-3 pl-3 border-l-2 border-border space-y-1.5">
                                    {item.tokens.map((t) => (
                                      <div
                                        key={`${t.token_id}-${t.user_id}`}
                                        className="flex items-center justify-between gap-2 text-xs bg-background/60 rounded-md px-3 py-2 border border-border/70"
                                      >
                                        <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              if (t.token_id > 0) {
                                                inspectToken(
                                                  t.token_id,
                                                  t.token_name || `Token#${t.token_id}`
                                                )
                                              }
                                            }}
                                            className="inline-flex items-center gap-1 font-mono font-medium text-foreground hover:text-primary transition-colors"
                                            title="查看令牌详情"
                                          >
                                            <Key className="h-3 w-3 text-muted-foreground" />
                                            <span>{t.token_name || `Token#${t.token_id}`}</span>
                                          </button>
                                          <span className="text-muted-foreground">·</span>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              openUserAnalysisFromIP(t.user_id, t.username)
                                            }}
                                            className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
                                            title="查看用户风控画像"
                                          >
                                            <Users className="h-3 w-3" />
                                            <span className="font-medium text-foreground">
                                              {t.username || `用户 #${t.user_id}`}
                                            </span>
                                            <span className="font-mono text-[11px]">
                                              #{t.user_id}
                                            </span>
                                          </button>
                                        </div>
                                        <span className="font-mono font-medium tabular-nums text-foreground shrink-0">
                                          {formatNumber(t.request_count)} req
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )
                          })}
                      </div>

                      {sharedIps.length > ipPageSize && (
                        <div className="px-4 pb-3 border-t border-border/60">
                          <PaginationBar
                            page={ipPage.shared}
                            totalPages={Math.ceil(sharedIps.length / ipPageSize)}
                            total={sharedIps.length}
                            onPageChange={(next) => setIpPage((p) => ({ ...p, shared: next }))}
                          />
                        </div>
                      )}
                    </>
                  ) : (
                    <EmptyState
                      icon={ShieldCheck}
                      title="未发现多令牌共用 IP"
                      description="当前监控周期内没有多个 API 令牌共用同一出口 IP"
                      className="py-10 border-none rounded-none bg-transparent"
                    />
                  )}
                </CardContent>
              </Card>

              {/* Section 2: Multi-IP Tokens (Token Rotation / Suspected Leak) */}
              <Card className="overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-row items-center justify-between space-y-0">
                  <div className="flex items-center gap-2">
                    <ShieldBan className="h-4 w-4 text-red-600 dark:text-red-400" />
                    <CardTitle className="text-sm font-semibold">
                      单令牌多 IP（疑似密钥泄露 / 轮询池）
                    </CardTitle>
                    <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                      {multiIpTokens.length}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => void handleRefreshMultiIpTokens()}
                    disabled={ipRefreshing.tokens}
                    title="刷新多 IP 令牌"
                  >
                    <RefreshCw
                      className={cn('h-3.5 w-3.5', ipRefreshing.tokens && 'animate-spin')}
                    />
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  {multiIpTokens.length > 0 ? (
                    <div className="p-3 space-y-2">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>API 令牌</TableHead>
                            <TableHead className="w-24">关联 IP 数</TableHead>
                            <TableHead>所属用户</TableHead>
                            <TableHead className="text-right">请求总量</TableHead>
                            <TableHead className="text-right w-32">操作</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {multiIpTokens
                            .slice((ipPage.tokens - 1) * ipPageSize, ipPage.tokens * ipPageSize)
                            .map((item) => {
                              const expanded = expandedTokens.has(item.token_id)
                              return (
                                <React.Fragment key={item.token_id}>
                                  <TableRow className="group">
                                    <TableCell>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => toggleTokenExpand(item.token_id)}
                                          className="text-left hover:text-primary transition-colors"
                                        >
                                          <div
                                            className="font-mono text-xs font-medium text-foreground truncate max-w-[180px]"
                                            title={item.token_name}
                                          >
                                            {item.token_name || `Token#${item.token_id}`}
                                          </div>
                                          <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                            #{item.token_id}
                                          </div>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            inspectToken(
                                              item.token_id,
                                              item.token_name || `Token#${item.token_id}`
                                            )
                                          }
                                          className="text-muted-foreground hover:text-foreground p-1 rounded"
                                          title="在抽屉查看令牌画像"
                                        >
                                          <ArrowUpRight className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </TableCell>
                                    <TableCell>
                                      <Badge
                                        variant={item.ip_count >= 5 ? 'destructive' : 'warning'}
                                        className="font-mono tabular-nums"
                                      >
                                        {item.ip_count} IP
                                      </Badge>
                                    </TableCell>
                                    <TableCell>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openUserAnalysisFromIP(item.user_id, item.username)
                                        }
                                        className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground hover:text-primary transition-colors"
                                      >
                                        <span>{item.username || `用户 #${item.user_id}`}</span>
                                        <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                          #{item.user_id}
                                        </span>
                                      </button>
                                    </TableCell>
                                    <TableCell className="text-right font-mono font-semibold text-xs tabular-nums">
                                      {formatNumber(item.request_count)}
                                    </TableCell>
                                    <TableCell className="text-right">
                                      <div className="inline-flex items-center gap-1">
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          className="h-7 px-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-500/10"
                                          onClick={() =>
                                            void handleDisableToken(
                                              item.token_id,
                                              item.token_name || `Token#${item.token_id}`
                                            )
                                          }
                                          title="禁用此令牌"
                                        >
                                          <Ban className="h-3.5 w-3.5 mr-1" />
                                          禁用
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="icon"
                                          className="h-7 w-7 text-muted-foreground"
                                          onClick={() => toggleTokenExpand(item.token_id)}
                                          title="展开来源 IP"
                                        >
                                          <ChevronDown
                                            className={cn(
                                              'h-3.5 w-3.5 transition-transform',
                                              expanded && 'rotate-180'
                                            )}
                                          />
                                        </Button>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                  {expanded && (
                                    <TableRow className="bg-muted/20 hover:bg-muted/20">
                                      <TableCell colSpan={5} className="py-3 px-4">
                                        <div className="text-[11px] font-medium text-muted-foreground mb-2">
                                          活跃来源 IP 分布（点击任意 IP 在右侧抽屉反查）
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                          {item.ips.map((ipObj) => (
                                            <button
                                              key={ipObj.ip}
                                              type="button"
                                              onClick={() => inspectIP(ipObj.ip)}
                                              className="flex items-center justify-between gap-2 text-xs bg-card rounded-md px-3 py-1.5 border border-border hover:border-foreground/30 transition-colors text-left"
                                            >
                                              <span className="flex items-center gap-1.5 min-w-0">
                                                <code className="font-mono text-foreground truncate">
                                                  {ipObj.ip}
                                                </code>
                                                {isCloudflareIp(ipObj.ip) && (
                                                  <Badge
                                                    variant="warning"
                                                    className="text-[9px] px-1 py-0"
                                                  >
                                                    CF
                                                  </Badge>
                                                )}
                                              </span>
                                              <span className="font-mono text-muted-foreground tabular-nums shrink-0">
                                                {formatNumber(ipObj.request_count)} req
                                              </span>
                                            </button>
                                          ))}
                                        </div>
                                      </TableCell>
                                    </TableRow>
                                  )}
                                </React.Fragment>
                              )
                            })}
                        </TableBody>
                      </Table>

                      {multiIpTokens.length > ipPageSize && (
                        <PaginationBar
                          page={ipPage.tokens}
                          totalPages={Math.ceil(multiIpTokens.length / ipPageSize)}
                          total={multiIpTokens.length}
                          onPageChange={(next) => setIpPage((p) => ({ ...p, tokens: next }))}
                        />
                      )}
                    </div>
                  ) : (
                    <EmptyState
                      icon={ShieldCheck}
                      title="未发现单令牌多 IP 异常"
                      description="当前时间窗口内所有令牌均在正常单出口范围内调用"
                      className="py-10 border-none rounded-none bg-transparent"
                    />
                  )}
                </CardContent>
              </Card>

              {/* Section 3: Multi-IP Users (≥ 3 IPs) */}
              <Card className="overflow-hidden">
                <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-row items-center justify-between space-y-0">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" />
                    <CardTitle className="text-sm font-semibold">
                      单用户多 IP 分布（出口数 ≥ 3）
                    </CardTitle>
                    <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                      {multiIpUsers.length}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => void handleRefreshMultiIpUsers()}
                    disabled={ipRefreshing.users}
                    title="刷新多 IP 用户"
                  >
                    <RefreshCw
                      className={cn('h-3.5 w-3.5', ipRefreshing.users && 'animate-spin')}
                    />
                  </Button>
                </CardHeader>
                <CardContent className="p-0">
                  {multiIpUsers.length > 0 ? (
                    <div className="p-3 space-y-2">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>用户</TableHead>
                            <TableHead className="w-24">独立 IP 数</TableHead>
                            <TableHead className="text-right">请求总量</TableHead>
                            <TableHead className="hidden md:table-cell">常用出口 IP</TableHead>
                            <TableHead className="text-right w-28">操作</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {multiIpUsers
                            .slice((ipPage.users - 1) * ipPageSize, ipPage.users * ipPageSize)
                            .map((item) => (
                              <TableRow key={item.user_id}>
                                <TableCell>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openUserAnalysisFromIP(item.user_id, item.username)
                                    }
                                    className="text-left group"
                                  >
                                    <div className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">
                                      {item.username || `用户 #${item.user_id}`}
                                    </div>
                                    <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                      #{item.user_id}
                                    </div>
                                  </button>
                                </TableCell>
                                <TableCell>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openUserIpsDialog(item.user_id, item.username)
                                    }
                                    title="查看该用户完整 IP 清单"
                                  >
                                    <Badge
                                      variant={item.ip_count >= 10 ? 'destructive' : 'outline'}
                                      className="font-mono tabular-nums hover:bg-accent cursor-pointer"
                                    >
                                      {item.ip_count} IP
                                    </Badge>
                                  </button>
                                </TableCell>
                                <TableCell className="text-right font-mono font-semibold text-xs tabular-nums">
                                  {formatNumber(item.request_count)}
                                </TableCell>
                                <TableCell className="hidden md:table-cell">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {item.top_ips.slice(0, 2).map((ipObj) => (
                                      <button
                                        key={ipObj.ip}
                                        type="button"
                                        onClick={() => inspectIP(ipObj.ip)}
                                        className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 hover:bg-accent px-2 py-0.5 text-xs font-mono text-foreground transition-colors"
                                        title="在抽屉速览该 IP"
                                      >
                                        <span>{ipObj.ip}</span>
                                        {isCloudflareIp(ipObj.ip) && (
                                          <span className="text-[10px] text-amber-600 dark:text-amber-400">
                                            CF
                                          </span>
                                        )}
                                      </button>
                                    ))}
                                    {item.ip_count > 2 && (
                                      <button
                                        type="button"
                                        className="text-xs font-mono tabular-nums text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded border border-border/70 hover:bg-accent transition-colors"
                                        onClick={() =>
                                          openUserIpsDialog(item.user_id, item.username)
                                        }
                                      >
                                        +{item.ip_count - 2}
                                      </button>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-7 px-2 text-xs"
                                      onClick={() =>
                                        openUserAnalysisFromIP(item.user_id, item.username)
                                      }
                                    >
                                      画像
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-muted-foreground hover:text-red-600 hover:bg-red-500/10"
                                      onClick={() =>
                                        handleQuickBanUser(
                                          item.user_id,
                                          item.username || `User#${item.user_id}`
                                        )
                                      }
                                      title="审查并封禁"
                                    >
                                      <ShieldBan className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                        </TableBody>
                      </Table>

                      {multiIpUsers.length > ipPageSize && (
                        <PaginationBar
                          page={ipPage.users}
                          totalPages={Math.ceil(multiIpUsers.length / ipPageSize)}
                          total={multiIpUsers.length}
                          onPageChange={(next) => setIpPage((p) => ({ ...p, users: next }))}
                        />
                      )}
                    </div>
                  ) : (
                    <EmptyState
                      icon={Activity}
                      title="暂无多 IP 用户"
                      description="当前窗口内没有使用 3 个及以上独立 IP 的用户"
                      className="py-10 border-none rounded-none bg-transparent"
                    />
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 3: BANNED LIST (封禁列表)
      ════════════════════════════════════════════════════════════════════════ */}
      {view === 'banned_list' && (
        <div className="space-y-3">
          <FilterToolbar
            rightSlot={
              <span className="text-xs text-muted-foreground tabular-nums">
                当前共封禁 <strong className="text-foreground font-medium">{bannedTotal}</strong> 人
              </span>
            }
          >
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="搜索被封禁用户名，按回车检索..."
                className="pl-8 h-8 text-xs"
                value={bannedSearch}
                onChange={(e) => setBannedSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void fetchBannedUsers(1)}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => void fetchBannedUsers(1)}
              disabled={bannedLoading}
            >
              查询
            </Button>
            {bannedSearch && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 text-xs text-muted-foreground"
                onClick={() => {
                  setBannedSearch('')
                  void fetchBannedUsers(1, false, '')
                }}
              >
                清除
              </Button>
            )}
          </FilterToolbar>

          {bannedLoading ? (
            <TableSkeleton rows={6} columns={6} />
          ) : bannedUsers.length === 0 ? (
            <EmptyState
              icon={ShieldCheck}
              title={bannedSearch ? '未找到匹配的封禁账号' : '当前无封禁用户'}
              description={
                bannedSearch
                  ? '可尝试清除关键词后重新检索'
                  : '平台运行正常，用户名录中暂无处于禁用状态的账号'
              }
              action={
                bannedSearch ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setBannedSearch('')
                      void fetchBannedUsers(1, false, '')
                    }}
                  >
                    清除搜索条件
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>被封禁用户</TableHead>
                    <TableHead className="text-right">历史请求 / 消耗</TableHead>
                    <TableHead>封禁时间</TableHead>
                    <TableHead>执行人</TableHead>
                    <TableHead>封禁原因与来源</TableHead>
                    <TableHead className="text-right w-36">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bannedUsers.map((user) => {
                    const bannedDate = user.banned_at ? new Date(user.banned_at * 1000) : null
                    const openSnapshot = () => {
                      const mockItem: LeaderboardItem = {
                        user_id: user.id,
                        username: user.username,
                        user_status: 2,
                        request_count: user.request_count,
                        failure_requests: 0,
                        failure_rate: 0,
                        quota_used: user.used_quota,
                        prompt_tokens: 0,
                        completion_tokens: 0,
                        unique_ips: 0,
                      }
                      openUserDialog(mockItem, '24h', user.banned_at || undefined)
                    }

                    return (
                      <TableRow key={user.id}>
                        <TableCell>
                          <button
                            type="button"
                            onClick={openSnapshot}
                            className="text-left group flex items-center gap-2.5"
                            title="打开封禁时刻快照画像"
                          >
                            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-red-500/20 bg-red-500/10 text-xs font-mono font-semibold text-red-600 dark:text-red-400">
                              {(user.display_name || user.username || '#')[0]?.toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs sm:text-sm font-medium text-foreground group-hover:text-primary transition-colors truncate max-w-[160px]">
                                  {user.display_name || user.username}
                                </span>
                                <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                  #{user.id}
                                </span>
                              </div>
                              <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">
                                {user.display_name && user.display_name !== user.username
                                  ? `@${user.username} · `
                                  : ''}
                                {user.email || '未绑定邮箱'}
                              </div>
                            </div>
                          </button>
                        </TableCell>

                        <TableCell className="text-right tabular-nums">
                          <div className="text-xs font-medium text-foreground">
                            {formatNumber(user.request_count)} 次
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            {formatQuota(user.used_quota)}
                          </div>
                        </TableCell>

                        <TableCell className="tabular-nums text-xs">
                          {bannedDate ? (
                            <div>
                              <div className="text-foreground font-medium">
                                {bannedDate.toLocaleDateString('zh-CN', {
                                  year: 'numeric',
                                  month: '2-digit',
                                  day: '2-digit',
                                })}
                              </div>
                              <div className="text-[11px] font-mono text-muted-foreground">
                                {bannedDate.toLocaleTimeString('zh-CN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </div>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>

                        <TableCell>
                          <span className="text-xs font-mono text-muted-foreground">
                            {user.ban_operator || 'System'}
                          </span>
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {renderReasonBadge(user.ban_reason)}
                            {user.ban_context?.source && (
                              <Badge
                                variant="outline"
                                className="text-[10px] px-1.5 py-0 font-normal text-muted-foreground"
                              >
                                {formatSourceLabel(user.ban_context.source)}
                              </Badge>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2.5 text-xs"
                              disabled={mutating}
                              onClick={() =>
                                setBanConfirmDialog({
                                  open: true,
                                  type: 'unban',
                                  userId: user.id,
                                  username: user.username,
                                  displayName: user.display_name || undefined,
                                  reason: '',
                                  disableTokens: false,
                                  enableTokens: true,
                                })
                              }
                            >
                              解封
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-muted-foreground hover:text-foreground"
                              onClick={openSnapshot}
                              title="查看封禁时刻画像"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>

              <PaginationBar
                page={bannedPage}
                totalPages={bannedTotalPages}
                total={bannedTotal}
                onPageChange={(next) => void fetchBannedUsers(next)}
                loading={bannedLoading}
              />
            </>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 4: AUDIT LOGS (审计日志)
      ════════════════════════════════════════════════════════════════════════ */}
      {view === 'audit_logs' && (
        <div className="space-y-3">
          <FilterToolbar
            rightSlot={
              <span className="text-xs text-muted-foreground tabular-nums">
                本页 {filteredAuditRecords.length} / {records.length} 条
              </span>
            }
          >
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
              <Input
                placeholder="筛选本页用户名、用户 ID、原因或执行人..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
            </div>

            <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
              {(
                [
                  { id: 'all', label: '全部动作' },
                  { id: 'ban', label: '封禁' },
                  { id: 'unban', label: '解封' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAuditActionFilter(opt.id)}
                  className={cn(
                    'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                    auditActionFilter === opt.id
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </FilterToolbar>

          {recordsLoading ? (
            <TableSkeleton rows={8} columns={6} />
          ) : filteredAuditRecords.length === 0 ? (
            <EmptyState
              icon={Clock}
              title={records.length === 0 ? '暂无封禁与解封审计日志' : '没有符合筛选条件的审计记录'}
              description="所有人工处置、IP 监控拦截与 AI 自动封禁操作均会在此留痕"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-36">记录时间</TableHead>
                    <TableHead className="w-28">动作</TableHead>
                    <TableHead>目标用户 / 令牌</TableHead>
                    <TableHead className="w-28">执行人</TableHead>
                    <TableHead>触发原因与快照指标</TableHead>
                    <TableHead className="text-right w-20">画像</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredAuditRecords.map((r) => {
                    const isTokenBan = r.context?.token_id !== undefined
                    const tokenName = r.context?.token_name || ''
                    const dateObj = new Date(r.created_at * 1000)

                    const openTargetUser = () => {
                      const mockItem: LeaderboardItem = {
                        user_id: r.user_id,
                        username: r.username,
                        user_status: r.action === 'ban' ? 2 : 1,
                        request_count: 0,
                        failure_requests: 0,
                        failure_rate: 0,
                        quota_used: 0,
                        prompt_tokens: 0,
                        completion_tokens: 0,
                        unique_ips: 0,
                      }
                      openUserDialog(mockItem, '24h')
                    }

                    return (
                      <TableRow key={r.id}>
                        <TableCell className="tabular-nums">
                          <div className="font-mono text-xs font-medium text-foreground">
                            {dateObj.toLocaleTimeString('zh-CN', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            {dateObj
                              .toLocaleDateString('zh-CN', {
                                year: 'numeric',
                                month: '2-digit',
                                day: '2-digit',
                              })
                              .replace(/\//g, '-')}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            {r.action === 'ban' ? (
                              <Badge variant="destructive" className="text-[11px] gap-1">
                                <ShieldBan className="w-3 h-3" />
                                封禁
                              </Badge>
                            ) : (
                              <Badge variant="success" className="text-[11px] gap-1">
                                <ShieldCheck className="w-3 h-3" />
                                解封
                              </Badge>
                            )}
                            {isTokenBan && (
                              <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                                令牌级
                              </Badge>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={openTargetUser}
                              className="inline-flex items-center gap-1.5 text-left group w-fit"
                            >
                              <span className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">
                                {r.username || `用户 #${r.user_id}`}
                              </span>
                              <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                #{r.user_id}
                              </span>
                            </button>
                            {isTokenBan && (tokenName || r.context?.token_id) && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (r.context?.token_id) {
                                    inspectToken(
                                      r.context.token_id,
                                      tokenName || `Token#${r.context.token_id}`
                                    )
                                  }
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-mono text-muted-foreground hover:text-foreground w-fit"
                                title="查看关联令牌详情"
                              >
                                <Key className="h-3 w-3" />
                                <span className="truncate max-w-[160px]">
                                  {tokenName || `#${r.context.token_id}`}
                                </span>
                              </button>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <span className="text-xs font-mono text-muted-foreground">
                            {r.operator || 'System'}
                          </span>
                        </TableCell>

                        <TableCell>
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {renderReasonBadge(r.reason)}
                              {r.context?.source && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] px-1.5 py-0 font-normal text-muted-foreground"
                                >
                                  {formatSourceLabel(r.context.source)}
                                </Badge>
                              )}
                            </div>

                            {r.action === 'ban' &&
                              r.context &&
                              (r.context.risk ||
                                r.context.summary ||
                                r.context.risk_score !== undefined) && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                                  {r.context.risk?.requests_per_minute > 0 && (
                                    <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-muted-foreground">
                                      RPM{' '}
                                      <strong className="text-foreground">
                                        {r.context.risk.requests_per_minute.toFixed(1)}
                                      </strong>
                                    </span>
                                  )}
                                  {r.context.summary?.failure_rate !== undefined &&
                                    r.context.summary.failure_rate > 0 && (
                                      <span
                                        className={cn(
                                          'rounded border px-1.5 py-0.5',
                                          r.context.summary.failure_rate > 0.3
                                            ? 'border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400'
                                            : 'border-border bg-muted/40 text-muted-foreground'
                                        )}
                                      >
                                        FAIL {(r.context.summary.failure_rate * 100).toFixed(0)}%
                                      </span>
                                    )}
                                  {r.context.summary?.unique_ips > 1 && (
                                    <span className="rounded border border-border bg-muted/40 px-1.5 py-0.5 text-muted-foreground">
                                      IP{' '}
                                      <strong className="text-foreground">
                                        {r.context.summary.unique_ips}
                                      </strong>
                                    </span>
                                  )}
                                  {r.context.risk_score !== undefined && (
                                    <Badge
                                      variant={
                                        r.context.risk_score >= 8 ? 'destructive' : 'warning'
                                      }
                                      className="text-[10px] px-1.5 py-0 font-mono"
                                    >
                                      SCORE {r.context.risk_score}/10
                                    </Badge>
                                  )}
                                </div>
                              )}
                          </div>
                        </TableCell>

                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={openTargetUser}
                            title="查看行为轨迹"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>

              <PaginationBar
                page={recordsPage}
                totalPages={recordsTotalPages}
                onPageChange={(next) => void fetchBanRecords(next)}
                loading={recordsLoading}
              />
            </>
          )}
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          VIEW 5: AI AUTO-BAN (AI 封禁)
      ════════════════════════════════════════════════════════════════════════ */}
      {view === 'ai_ban' && (
        <div className="space-y-4">
          {/* 4 Bento KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              title="AI 巡检服务"
              value={aiConfig?.enabled ? '已启用' : '已停用'}
              subValue={
                (aiConfig?.scan_interval_minutes ?? 0) > 0
                  ? `每 ${aiConfig?.scan_interval_minutes} 分钟定时巡检`
                  : '当前为手动触发模式'
              }
              icon={aiConfig?.enabled ? ShieldCheck : ShieldBan}
              color={aiConfig?.enabled ? 'emerald' : 'gray'}
            />
            <StatCard
              title="执行策略模式"
              value={aiConfig?.dry_run !== false ? '试运行 (Dry-Run)' : '正式封禁'}
              subValue={aiConfig?.dry_run !== false ? '仅评估留痕，不封禁账号' : '评分 ≥8 且高置信自动封禁'}
              icon={Activity}
              color={aiConfig?.dry_run !== false ? 'amber' : 'red'}
            />
            <StatCard
              title="研判模型"
              value={aiConfig?.model || '未配置'}
              subValue={aiConfig?.base_url || '点击下方展开 API 配置'}
              icon={Cpu}
              onClick={() => setAiConfigExpanded(true)}
            />
            <StatCard
              title="1h 待审可疑账号"
              value={aiSuspiciousUsers.length}
              subValue={`白名单保护 ${aiConfig?.whitelist_count || 0} 人`}
              icon={AlertTriangle}
              color={aiSuspiciousUsers.length > 0 ? 'amber' : 'gray'}
            />
          </div>

          {/* API Health Suspended / Failure Banners */}
          {aiConfig?.api_health?.suspended && (
            <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-red-700 dark:text-red-300">
                    AI 接口熔断暂停中
                  </div>
                  <div className="text-red-600/90 dark:text-red-400/90 tabular-nums">
                    连续调用失败 {aiConfig.api_health.consecutive_failures} 次
                    {aiConfig.api_health.cooldown_remaining > 0 &&
                      `，剩余冷却 ${aiConfig.api_health.cooldown_remaining} 秒`}
                    {aiConfig.api_health.last_error && (
                      <div className="font-mono mt-1 break-all">
                        错误: {aiConfig.api_health.last_error}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleResetApiHealth()}
                className="h-8 text-xs shrink-0 self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                重置熔断状态
              </Button>
            </div>
          )}

          {aiConfig?.api_health &&
            !aiConfig.api_health.suspended &&
            aiConfig.api_health.consecutive_failures > 0 && (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-3 flex items-start gap-3 text-xs">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-amber-800 dark:text-amber-300 space-y-0.5">
                  <div className="font-medium">
                    AI 接口近期连续失败 {aiConfig.api_health.consecutive_failures} 次
                  </div>
                  {aiConfig.api_health.last_error && (
                    <div className="font-mono text-[11px] opacity-90 break-all">
                      {aiConfig.api_health.last_error}
                    </div>
                  )}
                </div>
              </div>
            )}

          {/* Collapsible API Configuration Card */}
          <Card className="overflow-hidden">
            <div className="px-4 py-3 flex items-center justify-between gap-3 bg-card">
              <button
                type="button"
                onClick={() => setAiConfigExpanded((v) => !v)}
                className="flex items-center gap-2.5 text-left flex-1 min-w-0"
              >
                <Settings className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-sm font-semibold text-foreground">
                  AI 模型接口与巡检策略配置
                </span>
                {((aiConfig?.excluded_models?.length || 0) > 0 ||
                  (aiConfig?.excluded_groups?.length || 0) > 0 ||
                  aiConfig?.custom_prompt) && (
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
                    已启用高级规则
                  </Badge>
                )}
                <ChevronDown
                  className={cn(
                    'h-4 w-4 text-muted-foreground transition-transform ml-1',
                    aiConfigExpanded && 'rotate-180'
                  )}
                />
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
                  onClick={handleOpenPromptDialog}
                >
                  <Filter className="w-3.5 h-3.5" />
                  高级规则
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1"
                  onClick={() => setIsAiLogicModalOpen(true)}
                >
                  <Globe className="w-3.5 h-3.5" />
                  运行逻辑
                </Button>
              </div>
            </div>

            {aiConfigExpanded && (
              <div className="p-4 pt-3 border-t border-border bg-muted/15 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Left Column: Endpoint & Secret */}
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">
                        OpenAI 兼容 API 地址
                      </label>
                      <Input
                        placeholder="https://api.openai.com/v1"
                        value={aiConfigEdit.base_url}
                        onChange={(e) =>
                          setAiConfigEdit((prev) => ({ ...prev, base_url: e.target.value }))
                        }
                        className="h-8 text-xs font-mono bg-card"
                      />
                      {aiConfigEdit.base_url && (
                        <p className="text-[11px] font-mono text-muted-foreground break-all">
                          请求端点:{' '}
                          <span className="text-foreground">
                            {aiConfigEdit.base_url.replace(/\/+$/, '')}
                            {/\/v1$/.test(aiConfigEdit.base_url.replace(/\/+$/, '')) ? '' : '/v1'}
                            /chat/completions
                          </span>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-foreground">API 密钥</label>
                        {aiConfig?.has_api_key && !aiConfigEdit.api_key && (
                          <span className="text-[11px] text-muted-foreground">
                            留空则沿用已保存密钥
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <Input
                          type={showApiKey ? 'text' : 'password'}
                          placeholder="sk-..."
                          value={
                            aiConfigEdit.api_key ||
                            (aiConfig?.has_api_key
                              ? showApiKey && aiConfig.api_key
                                ? aiConfig.api_key
                                : aiConfig.masked_api_key || ''
                              : '')
                          }
                          onChange={(e) =>
                            setAiConfigEdit((prev) => ({ ...prev, api_key: e.target.value }))
                          }
                          className="h-8 text-xs font-mono pr-8 bg-card"
                        />
                        {(aiConfig?.has_api_key || aiConfigEdit.api_key) && (
                          <button
                            type="button"
                            onClick={() => setShowApiKey((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                            title={showApiKey ? '隐藏密钥' : '显示密钥'}
                          >
                            {showApiKey ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Model, Test & Switches */}
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <label className="text-xs font-medium text-foreground">模型选择与连通性</label>
                      <div className="flex items-center gap-2">
                        <Select
                          value={aiConfigEdit.model}
                          onChange={(e) =>
                            setAiConfigEdit((prev) => ({ ...prev, model: e.target.value }))
                          }
                          className="flex-1 h-8 text-xs font-mono bg-card"
                        >
                          <option value="">选择评估模型...</option>
                          {aiModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.id}
                            </option>
                          ))}
                          {aiConfigEdit.model &&
                            !aiModels.find((m) => m.id === aiConfigEdit.model) && (
                              <option value={aiConfigEdit.model}>
                                {aiConfigEdit.model} (当前)
                              </option>
                            )}
                        </Select>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => void handleFetchModels(true)}
                          disabled={
                            aiModelLoading ||
                            !aiConfigEdit.base_url ||
                            (!aiConfigEdit.api_key && !aiConfig?.has_api_key)
                          }
                          className="h-8 w-8 shrink-0"
                          title="拉取模型列表"
                        >
                          {aiModelLoading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleTestModel()}
                          disabled={aiTesting || !aiConfigEdit.model}
                          className="h-8 text-xs shrink-0 gap-1.5"
                        >
                          {aiTesting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Activity className="h-3.5 w-3.5" />
                          )}
                          测试
                        </Button>
                      </div>

                      {aiTestResult && (
                        <div
                          className={cn(
                            'mt-2 rounded-lg border px-3 py-2 text-xs space-y-1.5',
                            aiTestResult.success
                              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300'
                          )}
                        >
                          <div className="flex items-center gap-2">
                            {aiTestResult.success ? (
                              <Check className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <X className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span className="font-medium">{aiTestResult.message}</span>
                            {aiTestResult.latency_ms && (
                              <span className="ml-auto font-mono tabular-nums opacity-80">
                                {aiTestResult.latency_ms} ms
                              </span>
                            )}
                          </div>
                          {aiTestResult.success && aiTestResult.test_message && (
                            <div className="space-y-1 pt-1 border-t border-emerald-500/20 text-[11px]">
                              <div>
                                <span className="font-medium">发送: </span>
                                <span className="opacity-90">{aiTestResult.test_message}</span>
                              </div>
                              <div>
                                <span className="font-medium">回复: </span>
                                <span className="opacity-90">
                                  {aiTestResult.response || '(无回复)'}
                                </span>
                              </div>
                              {aiTestResult.usage && (
                                <div className="font-mono tabular-nums opacity-75">
                                  Tokens: {aiTestResult.usage.prompt_tokens} +{' '}
                                  {aiTestResult.usage.completion_tokens} ={' '}
                                  {aiTestResult.usage.prompt_tokens +
                                    aiTestResult.usage.completion_tokens}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-card cursor-pointer">
                        <input
                          type="checkbox"
                          checked={aiConfigEdit.enabled}
                          onChange={(e) =>
                            setAiConfigEdit((prev) => ({ ...prev, enabled: e.target.checked }))
                          }
                          className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                        />
                        <div className="text-xs leading-snug">
                          <div className="font-medium text-foreground">启用 AI 封禁</div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            允许手动与定时 AI 评估
                          </div>
                        </div>
                      </label>

                      <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-border bg-card cursor-pointer">
                        <input
                          type="checkbox"
                          checked={aiConfigEdit.dry_run}
                          onChange={(e) =>
                            setAiConfigEdit((prev) => ({ ...prev, dry_run: e.target.checked }))
                          }
                          className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                        />
                        <div className="text-xs leading-snug">
                          <div className="font-medium text-foreground">试运行 (Dry-Run)</div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            仅记录评分，不真实封号
                          </div>
                        </div>
                      </label>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-medium text-foreground shrink-0">
                        定时巡检周期:
                      </span>
                      <Select
                        value={String(aiConfigEdit.scan_interval_minutes)}
                        onChange={(e) =>
                          setAiConfigEdit((prev) => ({
                            ...prev,
                            scan_interval_minutes: parseInt(e.target.value, 10) || 0,
                          }))
                        }
                        className="h-8 text-xs bg-card flex-1"
                      >
                        <option value={0}>关闭定时巡检（仅手动）</option>
                        <option value={15}>每 15 分钟</option>
                        <option value={30}>每 30 分钟</option>
                        <option value={60}>每 1 小时</option>
                        <option value={120}>每 2 小时</option>
                        <option value={360}>每 6 小时</option>
                        <option value={720}>每 12 小时</option>
                        <option value={1440}>每 24 小时</option>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-border/70">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setAiConfigExpanded(false)}
                  >
                    收起
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    onClick={handleOpenPromptDialog}
                  >
                    <Settings className="h-3.5 w-3.5" />
                    高级提示词与排除规则
                    {((aiConfig?.excluded_models?.length || 0) > 0 ||
                      (aiConfig?.excluded_groups?.length || 0) > 0 ||
                      aiConfig?.custom_prompt) && (
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 tabular-nums">
                        {(aiConfig?.excluded_models?.length || 0) +
                          (aiConfig?.excluded_groups?.length || 0) +
                          (aiConfig?.custom_prompt ? 1 : 0)}
                      </Badge>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 text-xs gap-1.5"
                    onClick={() => void handleSaveAiConfig()}
                    disabled={aiSaving}
                  >
                    {aiSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    保存配置
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Single-User AI Assessment Result Banner */}
          {aiAssessResult && (
            <Card className="border-foreground/25">
              <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-row items-center justify-between space-y-0">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-primary" />
                  单用户即时 AI 研判结果 · {aiAssessResult.username}
                  <span className="font-mono text-xs text-muted-foreground">
                    #{aiAssessResult.user_id}
                  </span>
                </CardTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setAiAssessResult(null)}
                >
                  关闭
                </Button>
              </CardHeader>
              <CardContent className="p-4 space-y-3.5">
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-border bg-background/50 p-3 text-center">
                    <div
                      className={cn(
                        'text-xl font-semibold tabular-nums',
                        aiAssessResult.assessment.risk_score >= 8
                          ? 'text-red-600 dark:text-red-400'
                          : aiAssessResult.assessment.risk_score >= 5
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {aiAssessResult.assessment.risk_score} / 10
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">风险评分</div>
                  </div>
                  <div className="rounded-lg border border-border bg-background/50 p-3 text-center">
                    <div className="text-xl font-semibold tabular-nums text-foreground">
                      {(aiAssessResult.assessment.confidence * 100).toFixed(0)}%
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">研判置信度</div>
                  </div>
                  <div className="rounded-lg border border-border bg-background/50 p-3 text-center">
                    <div
                      className={cn(
                        'text-base font-semibold mt-0.5',
                        aiAssessResult.assessment.action === 'ban'
                          ? 'text-red-600 dark:text-red-400'
                          : aiAssessResult.assessment.action === 'warn'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      )}
                    >
                      {aiAssessResult.assessment.action === 'ban'
                        ? '建议封禁'
                        : aiAssessResult.assessment.action === 'warn'
                          ? '风险告警'
                          : aiAssessResult.assessment.action === 'monitor'
                            ? '继续观察'
                            : '正常放行'}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-1">AI 决策建议</div>
                  </div>
                </div>

                <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs leading-relaxed">
                  <div className="text-[11px] font-medium text-muted-foreground mb-1">
                    AI 研判依据
                  </div>
                  <div className="text-foreground">{aiAssessResult.assessment.reason}</div>
                </div>

                {aiAssessResult.assessment.should_ban && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      className="h-8 text-xs gap-1.5"
                      onClick={() =>
                        setBanConfirmDialog({
                          open: true,
                          type: 'ban',
                          userId: aiAssessResult.user_id,
                          username: aiAssessResult.username,
                          reason: `[AI建议] ${aiAssessResult.assessment.reason}`,
                          disableTokens: true,
                          enableTokens: false,
                        })
                      }
                    >
                      <ShieldBan className="h-3.5 w-3.5" />
                      采纳建议并封禁
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Suspicious Users Candidate Table */}
          <Card className="overflow-hidden">
            <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-sm font-semibold">
                  近 1 小时异常特征候选用户
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  自动预筛命中跨城、高频或异常切换标签的活跃账号，可单点触发 AI 深度研判
                </CardDescription>
              </div>
              <Badge variant="secondary" className="font-mono text-xs tabular-nums">
                {aiSuspiciousUsers.length} 人
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              {aiLoading ? (
                <div className="p-3">
                  <TableSkeleton rows={5} columns={7} />
                </div>
              ) : aiSuspiciousUsers.length > 0 ? (
                <div className="p-3">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>候选用户</TableHead>
                        <TableHead>命中风险特征</TableHead>
                        <TableHead className="text-right">RPM</TableHead>
                        <TableHead className="text-right">1h 请求</TableHead>
                        <TableHead className="text-right">空回复率</TableHead>
                        <TableHead className="text-right">独立 IP</TableHead>
                        <TableHead className="text-right w-32">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {aiSuspiciousUsers.map((user) => {
                        const openCandidate = () => {
                          const mockItem: LeaderboardItem = {
                            user_id: user.user_id,
                            username: user.username,
                            user_status: 1,
                            request_count: user.total_requests,
                            failure_requests: 0,
                            failure_rate: user.failure_rate / 100,
                            quota_used: 0,
                            prompt_tokens: 0,
                            completion_tokens: 0,
                            unique_ips: user.unique_ips,
                          }
                          openUserDialog(mockItem, '1h')
                        }
                        return (
                          <TableRow key={user.user_id}>
                            <TableCell>
                              <button
                                type="button"
                                onClick={openCandidate}
                                className="text-left group"
                              >
                                <div className="text-xs font-medium text-foreground group-hover:text-primary transition-colors">
                                  {user.username || `用户 #${user.user_id}`}
                                </div>
                                <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                  #{user.user_id}
                                </div>
                              </button>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {user.risk_flags.map((flag) => (
                                  <Badge
                                    key={flag}
                                    variant={getRiskFlagVariant(flag)}
                                    className="text-[11px] font-normal"
                                  >
                                    {RISK_FLAG_LABELS[flag] || flag}
                                  </Badge>
                                ))}
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {user.rpm}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs font-medium tabular-nums">
                              {formatNumber(user.total_requests)}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              <span
                                className={cn(
                                  user.empty_rate >= 80
                                    ? 'text-red-600 dark:text-red-400 font-semibold'
                                    : 'text-muted-foreground'
                                )}
                              >
                                {user.empty_rate}%
                              </span>
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {user.unique_ips}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs"
                                  onClick={openCandidate}
                                >
                                  画像
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="h-7 px-2 text-xs gap-1"
                                  onClick={() => void handleAiAssess(user.user_id)}
                                  disabled={
                                    aiAssessing === user.user_id || !aiConfig?.enabled
                                  }
                                  title="调用 AI 模型单独评估该用户"
                                >
                                  {aiAssessing === user.user_id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Cpu className="h-3 w-3" />
                                  )}
                                  评估
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <EmptyState
                  icon={ShieldCheck}
                  title="近 1 小时未发现异常特征账号"
                  description="当前实时流量未触发多城市跳变或高频空回复等风险规则"
                  className="py-12 border-none rounded-none bg-transparent"
                />
              )}
            </CardContent>
          </Card>

          {/* AI Scan History Table */}
          <Card className="overflow-hidden">
            <CardHeader className="py-3 px-4 border-b border-border/70 bg-muted/20 flex-row items-center justify-between space-y-0">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <CardTitle className="text-sm font-semibold">AI 巡检批次历史</CardTitle>
                <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
                  {aiAuditLogsTotal}
                </Badge>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleClearAuditLogs()}
                  disabled={aiAuditLogsLoading || aiAuditLogsTotal === 0}
                  className="h-7 px-2.5 text-xs text-red-600 dark:text-red-400 hover:bg-red-500/10"
                >
                  清空记录
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => void fetchAiAuditLogs(true, aiAuditLogsPage)}
                  disabled={aiAuditLogsLoading}
                  className="h-7 w-7"
                  title="刷新巡检历史"
                >
                  <RefreshCw
                    className={cn('h-3.5 w-3.5', aiAuditLogsLoading && 'animate-spin')}
                  />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {aiAuditLogsLoading && aiAuditLogs.length === 0 ? (
                <div className="p-3">
                  <TableSkeleton rows={5} columns={8} />
                </div>
              ) : aiAuditLogs.length > 0 ? (
                <div className="p-3 space-y-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>批次 ID</TableHead>
                        <TableHead>状态</TableHead>
                        <TableHead>模式</TableHead>
                        <TableHead className="text-right">扫描</TableHead>
                        <TableHead className="text-right">封禁</TableHead>
                        <TableHead className="text-right">告警</TableHead>
                        <TableHead className="text-right">错误</TableHead>
                        <TableHead className="text-right">耗时</TableHead>
                        <TableHead className="text-right">执行时间</TableHead>
                        <TableHead>异常摘要</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {aiAuditLogs.map((log) => (
                        <TableRow
                          key={log.id}
                          className="cursor-pointer"
                          onClick={() => setSelectedAuditLog(log)}
                        >
                          <TableCell className="font-mono text-xs text-foreground">
                            {log.scan_id}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                log.status === 'success'
                                  ? 'success'
                                  : log.status === 'partial'
                                    ? 'warning'
                                    : log.status === 'failed' || log.status === 'suspended'
                                      ? 'destructive'
                                      : 'secondary'
                              }
                              className="text-[11px]"
                            >
                              {log.status === 'success'
                                ? '成功'
                                : log.status === 'partial'
                                  ? '部分成功'
                                  : log.status === 'failed'
                                    ? '失败'
                                    : log.status === 'empty'
                                      ? '无候选'
                                      : log.status === 'suspended'
                                        ? '熔断暂停'
                                        : log.status === 'skipped'
                                          ? '跳过'
                                          : log.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={log.dry_run ? 'secondary' : 'destructive'}
                              className="text-[11px] font-normal"
                            >
                              {log.dry_run ? '试运行' : '正式'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            {log.total_scanned}
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            <span
                              className={cn(
                                log.banned_count > 0
                                  ? 'font-semibold text-red-600 dark:text-red-400'
                                  : 'text-muted-foreground'
                              )}
                            >
                              {log.banned_count}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            <span
                              className={cn(
                                log.warned_count > 0
                                  ? 'font-semibold text-amber-600 dark:text-amber-400'
                                  : 'text-muted-foreground'
                              )}
                            >
                              {log.warned_count}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs tabular-nums">
                            <span
                              className={cn(
                                log.error_count > 0
                                  ? 'font-semibold text-red-600 dark:text-red-400'
                                  : 'text-muted-foreground'
                              )}
                            >
                              {log.error_count}
                            </span>
                          </TableCell>
                          <TableCell className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                            {log.elapsed_seconds}s
                          </TableCell>
                          <TableCell className="text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                            {new Date(log.created_at * 1000).toLocaleString('zh-CN')}
                          </TableCell>
                          <TableCell className="max-w-[180px]">
                            {log.error_message ? (
                              <span
                                className="text-xs text-red-600 dark:text-red-400 truncate block"
                                title={log.error_message}
                              >
                                {log.error_message}
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">-</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  <PaginationBar
                    page={aiAuditLogsPage}
                    totalPages={Math.max(1, Math.ceil(aiAuditLogsTotal / aiAuditLogsLimit))}
                    total={aiAuditLogsTotal}
                    onPageChange={(next) => setAiAuditLogsPage(next)}
                    loading={aiAuditLogsLoading}
                  />
                </div>
              ) : (
                <EmptyState
                  icon={Clock}
                  title="暂无 AI 巡检批次记录"
                  description="执行手动 AI 扫描或开启定时巡检后，每批次研判报告将归档于此"
                  className="py-10 border-none rounded-none bg-transparent"
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════════
          SHEETS & DIALOGS
      ════════════════════════════════════════════════════════════════════════ */}

      {/* 1. AI Audit Report Detail Right-Side Sheet */}
      <Sheet
        open={!!selectedAuditLog}
        onOpenChange={(open) => {
          if (!open) setSelectedAuditLog(null)
        }}
      >
        <SheetContent className="sm:max-w-2xl">
          {selectedAuditLog && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-2 pr-8 flex-wrap">
                  <Cpu className="h-4 w-4 text-primary" />
                  <SheetTitle>AI 巡检批次报告</SheetTitle>
                  <Badge
                    variant={selectedAuditLog.dry_run ? 'secondary' : 'destructive'}
                    className="text-[11px]"
                  >
                    {selectedAuditLog.dry_run ? '试运行' : '正式运行'}
                  </Badge>
                </div>
                <SheetDescription className="font-mono text-[11px] tabular-nums">
                  {selectedAuditLog.scan_id} ·{' '}
                  {new Date(selectedAuditLog.created_at * 1000).toLocaleString('zh-CN')}
                </SheetDescription>
              </SheetHeader>

              <SheetBody className="space-y-4">
                <div className="grid grid-cols-4 divide-x divide-border rounded-lg border border-border bg-card overflow-hidden">
                  {[
                    { label: '扫描总数', value: selectedAuditLog.total_scanned },
                    {
                      label: '封禁账号',
                      value: selectedAuditLog.banned_count,
                      tone:
                        selectedAuditLog.banned_count > 0
                          ? 'text-red-600 dark:text-red-400'
                          : undefined,
                    },
                    {
                      label: '风险告警',
                      value: selectedAuditLog.warned_count,
                      tone:
                        selectedAuditLog.warned_count > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : undefined,
                    },
                    { label: '跳过/放行', value: selectedAuditLog.skipped_count },
                  ].map((s) => (
                    <div key={s.label} className="p-3 text-center">
                      <div
                        className={cn(
                          'text-lg font-semibold tabular-nums',
                          s.tone || 'text-foreground'
                        )}
                      >
                        {s.value}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{s.label}</div>
                    </div>
                  ))}
                </div>

                {selectedAuditLog.error_message && (
                  <div className="rounded-lg border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400 font-mono break-all">
                    {selectedAuditLog.error_message}
                  </div>
                )}

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">逐账号研判记录</span>
                    <span className="text-muted-foreground tabular-nums">
                      {selectedAuditLog.details?.length || 0} 条
                    </span>
                  </div>

                  {!selectedAuditLog.details?.length ? (
                    <EmptyState
                      icon={ShieldCheck}
                      title="本批次无详细处理项"
                      description="扫描周期内未命中需要调用大模型评估的候选账号"
                      className="py-8 bg-card"
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {selectedAuditLog.details.map((detail: any, idx: number) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-border bg-card p-3.5 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAuditLog(null)
                                openUserAnalysisFromIP(
                                  detail.user_id,
                                  detail.username || `用户${detail.user_id}`
                                )
                              }}
                              className="inline-flex items-center gap-1.5 text-left hover:text-primary transition-colors"
                            >
                              <span className="text-xs font-semibold text-foreground">
                                {detail.username || `用户 #${detail.user_id}`}
                              </span>
                              <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                #{detail.user_id}
                              </span>
                            </button>

                            <Badge
                              variant={
                                detail.action === 'ban'
                                  ? 'destructive'
                                  : detail.action === 'warn'
                                    ? 'warning'
                                    : 'secondary'
                              }
                              className="text-[11px]"
                            >
                              {detail.action === 'ban'
                                ? '已封禁'
                                : detail.action === 'warn'
                                  ? '已告警'
                                  : detail.action === 'monitor'
                                    ? '观察中'
                                    : detail.action}
                            </Badge>
                          </div>

                          {detail.assessment ? (
                            <div className="rounded-md border border-border/70 bg-muted/25 p-3 space-y-2 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums">
                                <div className="flex items-center gap-4">
                                  <span>
                                    评分:{' '}
                                    <strong
                                      className={cn(
                                        detail.assessment.risk_score >= 8
                                          ? 'text-red-600 dark:text-red-400'
                                          : detail.assessment.risk_score >= 5
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-emerald-600 dark:text-emerald-400'
                                      )}
                                    >
                                      {detail.assessment.risk_score}/10
                                    </strong>
                                  </span>
                                  <span>
                                    置信度:{' '}
                                    <strong className="text-foreground">
                                      {(detail.assessment.confidence * 100).toFixed(0)}%
                                    </strong>
                                  </span>
                                </div>
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  {detail.assessment.prompt_tokens || 0} in /{' '}
                                  {detail.assessment.completion_tokens || 0} out ·{' '}
                                  {detail.assessment.api_duration_ms ||
                                    detail.assessment.cost_time ||
                                    '-'}{' '}
                                  ms
                                </span>
                              </div>
                              {detail.assessment.reason && (
                                <p className="text-muted-foreground leading-relaxed border-t border-border/60 pt-2">
                                  {detail.assessment.reason}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="text-xs text-muted-foreground">
                              {detail.message || '无模型评估详情'}
                            </div>
                          )}

                          {detail.message && detail.action === 'error' && (
                            <div className="rounded border border-red-500/20 bg-red-500/10 p-2 text-xs text-red-600 dark:text-red-400">
                              {detail.message}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </SheetBody>

              <SheetFooter>
                <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                  总耗时 {selectedAuditLog.elapsed_seconds}s
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setSelectedAuditLog(null)}
                >
                  关闭
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* 2. AI System Runtime Logic Guide Modal */}
      <Dialog open={isAiLogicModalOpen} onOpenChange={setIsAiLogicModalOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Cpu className="h-4 w-4 text-primary" />
              AI 自动封禁三阶段运行逻辑
            </DialogTitle>
            <DialogDescription>
              基于实时行为指纹预筛与大模型复核的分级风控流水线
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 py-2">
            <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-card border border-border font-mono text-[11px]">
                  1
                </span>
                规则预筛
              </div>
              <ul className="text-xs text-muted-foreground space-y-1.5 leading-relaxed">
                <li>· 仅对近 1h 有效请求 ≥ 50 的活跃用户触发，节约 Token 成本。</li>
                <li>· 命中跨城/跨境跳变、高频空回复或多城市并发特征。</li>
                <li>· 管理员、手动白名单与 24h 冷却期内账号自动豁免。</li>
              </ul>
            </div>

            <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-card border border-border font-mono text-[11px]">
                  2
                </span>
                大模型研判
              </div>
              <ul className="text-xs text-muted-foreground space-y-1.5 leading-relaxed">
                <li>· 聚合 IP 停留时长、切换间隔、模型分布与黑白名单命中情况。</li>
                <li>· 区分校园网/移动网络同城换 IP 与真实共享代理池行为。</li>
                <li>· 输出结构化风险评分 (1–10)、置信度与中文研判依据。</li>
              </ul>
            </div>

            <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-card border border-border font-mono text-[11px]">
                  3
                </span>
                分级处置
              </div>
              <div className="space-y-2 pt-0.5">
                <div className="rounded border border-red-500/20 bg-red-500/10 px-2.5 py-1.5 text-xs">
                  <div className="font-semibold text-red-600 dark:text-red-400">自动封禁 (Ban)</div>
                  <div className="text-[11px] text-muted-foreground">
                    评分 ≥ 8 且 置信度 ≥ 80%（正式模式）
                  </div>
                </div>
                <div className="rounded border border-amber-500/20 bg-amber-500/10 px-2.5 py-1.5 text-xs">
                  <div className="font-semibold text-amber-600 dark:text-amber-400">
                    风险告警 (Warn)
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    评分 ≥ 6 或处于试运行模式
                  </div>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={() => setIsAiLogicModalOpen(false)}
            >
              我已了解
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 3. User Full IP List Dialog */}
      <Dialog open={userIpsDialogOpen} onOpenChange={setUserIpsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[82vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-5 py-4 border-b border-border shrink-0">
            <div className="flex items-center justify-between pr-6">
              <div>
                <DialogTitle className="text-base flex items-center gap-2">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  用户访问出口 IP 清单
                </DialogTitle>
                <DialogDescription className="mt-1 flex items-center gap-2">
                  <span className="font-medium text-foreground">
                    {selectedUserForIps?.username}
                  </span>
                  <span className="font-mono">#{selectedUserForIps?.id}</span>
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {WINDOW_LABELS[ipWindow]}
                  </Badge>
                </DialogDescription>
              </div>
              <Badge variant="outline" className="font-mono tabular-nums">
                {userIpsData.length} IP
              </Badge>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 p-4">
            {userIpsLoading ? (
              <TableSkeleton rows={5} columns={4} />
            ) : userIpsData.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>IP 地址（点击抽屉反查）</TableHead>
                    <TableHead className="text-right">请求次数</TableHead>
                    <TableHead className="text-right">首次访问</TableHead>
                    <TableHead className="text-right">最近访问</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {userIpsData.map((ipObj, idx) => (
                    <TableRow key={ipObj.ip}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-muted-foreground tabular-nums w-5">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setUserIpsDialogOpen(false)
                              inspectIP(ipObj.ip)
                            }}
                            className="inline-flex items-center gap-1 rounded border border-border bg-muted/40 hover:bg-accent px-2 py-0.5 text-xs font-mono text-foreground transition-colors"
                          >
                            <span>{ipObj.ip}</span>
                            <ArrowUpRight className="h-3 w-3 text-muted-foreground" />
                          </button>
                          {isCloudflareIp(ipObj.ip) && (
                            <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                              CF
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono font-medium text-xs tabular-nums">
                        {formatNumber(ipObj.request_count)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                        {formatTime(ipObj.first_seen)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground tabular-nums">
                        {formatTime(ipObj.last_seen)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <EmptyState
                icon={Globe}
                title="未检索到访问 IP 记录"
                description="该用户在所选时间窗口内无记录在案的出口 IP"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* 4. Enable All IP Recording Confirmation Dialog */}
      <Dialog open={enableAllDialogOpen} onOpenChange={setEnableAllDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">开启全量用户 IP 记录</DialogTitle>
            <DialogDescription>
              将为所有未开启 IP 记录的用户批量启用日志 IP 采集（当前尚有{' '}
              <strong className="text-foreground tabular-nums">
                {ipStats?.disabled_count || 0}
              </strong>{' '}
              名用户未开启）。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEnableAllDialogOpen(false)}
              disabled={enableAllLoading}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleEnableAllIPRecording()}
              disabled={enableAllLoading}
            >
              {enableAllLoading && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
              确认全量开启
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 5. User Analysis Right-Side Sheet */}
      {selected && (
        <UserAnalysisDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          userId={selected.item.user_id}
          username={selected.item.username}
          source="risk_center"
          initialWindow={selected.window}
          endTime={selected.endTime}
          hideWindowSelector
          contextData={{ window: selected.window, generated_at: generatedAt }}
          headerExtra={
            <>
              <Badge variant="outline" className="text-[11px] font-normal">
                {WINDOW_LABELS[selected.window]}
              </Badge>
              {selected.endTime && (
                <Badge variant="warning" className="text-[11px] font-normal tabular-nums">
                  封禁快照: {new Date(selected.endTime * 1000).toLocaleString('zh-CN')}
                </Badge>
              )}
            </>
          }
          onBanned={() => {
            void fetchLeaderboards()
            void fetchBannedUsers(1)
            void fetchBanRecords(1)
          }}
          onUnbanned={() => {
            void fetchLeaderboards()
            void fetchBannedUsers(bannedPage)
            void fetchBanRecords(recordsPage)
          }}
          onWhitelistChanged={() => {
            void fetchWhitelist()
            void fetchAiConfig()
          }}
        />
      )}

      {/* 6. Generic Confirm Dialog */}
      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => setConfirmDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">{confirmDialog.title}</DialogTitle>
            <DialogDescription>{confirmDialog.description}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              variant={confirmDialog.variant || 'default'}
              onClick={confirmDialog.onConfirm}
            >
              {confirmDialog.confirmText || '确认'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 7. Ban / Unban Confirm Dialog */}
      <Dialog
        open={banConfirmDialog.open}
        onOpenChange={(open) => setBanConfirmDialog((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {banConfirmDialog.type === 'ban' ? (
                <>
                  <ShieldBan className="h-4 w-4 text-red-600 dark:text-red-400" />
                  确认封禁用户
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  确认解封用户
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {banConfirmDialog.type === 'ban' ? '即将封禁账号 ' : '即将解除封禁账号 '}
              <strong className="text-foreground">
                {banConfirmDialog.displayName || banConfirmDialog.username}
              </strong>
              {banConfirmDialog.displayName &&
                banConfirmDialog.displayName !== banConfirmDialog.username && (
                  <span className="text-muted-foreground"> (@{banConfirmDialog.username})</span>
                )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-1">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">
                {banConfirmDialog.type === 'ban' ? '封禁原因' : '解封原因'}
              </label>
              <Select
                value={banConfirmDialog.reason}
                onChange={(e) =>
                  setBanConfirmDialog((prev) => ({ ...prev, reason: e.target.value }))
                }
                className="w-full h-9 text-xs"
              >
                {(banConfirmDialog.type === 'ban' ? BAN_REASONS : UNBAN_REASONS).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
                {banConfirmDialog.reason &&
                  !(banConfirmDialog.type === 'ban' ? BAN_REASONS : UNBAN_REASONS).some(
                    (o) => o.value === banConfirmDialog.reason
                  ) && (
                    <option value={banConfirmDialog.reason}>{banConfirmDialog.reason}</option>
                  )}
              </Select>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-foreground cursor-pointer select-none rounded-lg border border-border bg-muted/25 p-3">
              <input
                type="checkbox"
                checked={
                  banConfirmDialog.type === 'ban'
                    ? banConfirmDialog.disableTokens
                    : banConfirmDialog.enableTokens
                }
                onChange={(e) =>
                  banConfirmDialog.type === 'ban'
                    ? setBanConfirmDialog((prev) => ({
                        ...prev,
                        disableTokens: e.target.checked,
                      }))
                    : setBanConfirmDialog((prev) => ({
                        ...prev,
                        enableTokens: e.target.checked,
                      }))
                }
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span>
                {banConfirmDialog.type === 'ban'
                  ? '同时禁用该用户名下所有 API 令牌'
                  : '同时恢复启用该用户名下所有 API 令牌'}
              </span>
            </label>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBanConfirmDialog((prev) => ({ ...prev, open: false }))}
              disabled={mutating}
            >
              取消
            </Button>
            {banConfirmDialog.type === 'ban' ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={mutating}
                onClick={async () => {
                  setMutating(true)
                  try {
                    const response = await fetch(
                      `${apiUrl}/api/users/${banConfirmDialog.userId}/ban`,
                      {
                        method: 'POST',
                        headers: getAuthHeaders(),
                        body: JSON.stringify({
                          reason: banConfirmDialog.reason || null,
                          disable_tokens: banConfirmDialog.disableTokens,
                          context: {
                            source: 'risk_center',
                            window: selected?.window,
                            generated_at: generatedAt,
                          },
                        }),
                      }
                    )
                    const res = await response.json()
                    if (res.success) {
                      showToast('success', res.message || '已封禁')
                      setBanConfirmDialog((prev) => ({ ...prev, open: false }))
                      setDialogOpen(false)
                      void fetchLeaderboards()
                      void fetchBannedUsers(1)
                      void fetchBanRecords(1)
                    } else {
                      showToast('error', res.message || '封禁失败')
                    }
                  } catch (e) {
                    console.error('Failed to ban user:', e)
                    showToast('error', '封禁失败')
                  } finally {
                    setMutating(false)
                  }
                }}
              >
                {mutating ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                ) : (
                  <ShieldBan className="h-3.5 w-3.5 mr-1.5" />
                )}
                确认封禁
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={mutating}
                onClick={async () => {
                  setMutating(true)
                  try {
                    const response = await fetch(
                      `${apiUrl}/api/users/${banConfirmDialog.userId}/unban`,
                      {
                        method: 'POST',
                        headers: getAuthHeaders(),
                        body: JSON.stringify({
                          reason: banConfirmDialog.reason || null,
                          enable_tokens: banConfirmDialog.enableTokens,
                          context: {
                            source: 'risk_center',
                          },
                        }),
                      }
                    )
                    const res = await response.json()
                    if (res.success) {
                      showToast('success', res.message || '已解封')
                      setBanConfirmDialog((prev) => ({ ...prev, open: false }))
                      setDialogOpen(false)
                      void fetchLeaderboards()
                      void fetchBannedUsers(bannedPage)
                      void fetchBanRecords(recordsPage)
                    } else {
                      showToast('error', res.message || '解封失败')
                    }
                  } catch (e) {
                    console.error('Failed to unban user:', e)
                    showToast('error', '解封失败')
                  } finally {
                    setMutating(false)
                  }
                }}
              >
                {mutating ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 mr-1.5" />
                )}
                确认解封
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 8. AI Whitelist Management Dialog */}
      <Dialog open={whitelistModalOpen} onOpenChange={setWhitelistModalOpen}>
        <DialogContent className="max-w-2xl max-h-[82vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-5 py-4 border-b border-border shrink-0">
            <div className="flex items-center justify-between pr-6">
              <div>
                <DialogTitle className="text-base flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  AI 巡检豁免白名单
                </DialogTitle>
                <DialogDescription className="mt-1">
                  白名单用户与管理员 (role ≥ 10) 将在 AI 自动扫描与封禁流程中自动豁免。
                </DialogDescription>
              </div>
              <Badge variant="secondary" className="font-mono tabular-nums">
                {whitelist.length} 人
              </Badge>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 p-4 space-y-4">
            {/* Search & Add */}
            <div className="space-y-2.5">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  <Input
                    placeholder="输入用户名或用户 ID 搜索添加..."
                    value={whitelistSearchQuery}
                    onChange={(e) => setWhitelistSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && whitelistSearchQuery.trim()) {
                        void searchWhitelistUser(whitelistSearchQuery)
                      }
                    }}
                    className="h-8 pl-8 pr-8 text-xs"
                  />
                  {whitelistSearching && (
                    <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-muted-foreground" />
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => void searchWhitelistUser(whitelistSearchQuery)}
                  disabled={!whitelistSearchQuery.trim() || whitelistSearching}
                >
                  搜索
                </Button>
              </div>

              {whitelistSearchResults.length > 0 && (
                <div className="rounded-lg border border-border bg-card overflow-hidden">
                  <div className="px-3 py-1.5 bg-muted/40 text-[11px] font-medium text-muted-foreground border-b border-border">
                    搜索结果 ({whitelistSearchResults.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto custom-scrollbar divide-y divide-border/70">
                    {whitelistSearchResults.map((user) => (
                      <div
                        key={user.user_id}
                        className="flex items-center justify-between px-3 py-2 hover:bg-muted/30 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-foreground">
                              {user.display_name || user.username}
                            </span>
                            {user.display_name && user.display_name !== user.username && (
                              <span className="text-[11px] text-muted-foreground">
                                @{user.username}
                              </span>
                            )}
                            {user.is_admin && (
                              <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                                管理员
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
                            #{user.user_id}
                          </div>
                        </div>
                        <div>
                          {user.in_whitelist ? (
                            <Badge variant="success" className="text-[11px] gap-1">
                              <Check className="h-3 w-3" />
                              已豁免
                            </Badge>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void addToWhitelist(user.user_id)}
                              className="h-7 text-xs"
                            >
                              加入白名单
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Current Whitelist */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-foreground">当前生效白名单</h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => void fetchWhitelist()}
                  disabled={whitelistLoading}
                  className="h-7 px-2 text-xs text-muted-foreground"
                >
                  <RefreshCw
                    className={cn('h-3 w-3 mr-1', whitelistLoading && 'animate-spin')}
                  />
                  刷新
                </Button>
              </div>

              {whitelistLoading ? (
                <TableSkeleton rows={4} columns={3} />
              ) : whitelist.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>用户</TableHead>
                      <TableHead className="w-28">保护类型</TableHead>
                      <TableHead className="text-right w-24">操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {whitelist.map((user) => (
                      <TableRow key={user.user_id}>
                        <TableCell>
                          <div className="text-xs font-medium text-foreground">
                            {user.display_name || user.username}
                            {user.display_name && user.display_name !== user.username && (
                              <span className="ml-1.5 text-muted-foreground font-normal">
                                @{user.username}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground tabular-nums">
                            #{user.user_id}
                          </div>
                        </TableCell>
                        <TableCell>
                          {user.is_admin ? (
                            <Badge variant="warning" className="text-[11px] font-normal">
                              管理员 (自动)
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="text-[11px] font-normal">
                              手动添加
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {!user.is_admin && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => void removeFromWhitelist(user.user_id)}
                              className="h-7 px-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-500/10"
                            >
                              移除
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <EmptyState
                  icon={ShieldCheck}
                  title="白名单暂无手动条目"
                  description="可通过上方搜索框将测试账号或企业网关账号加入白名单"
                  className="py-8"
                />
              )}
            </div>
          </div>

          <DialogFooter className="px-5 py-3 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                setWhitelistModalOpen(false)
                setWhitelistSearchQuery('')
                setWhitelistSearchResults([])
              }}
            >
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 9. AI Advanced Prompt, IP Lists & Excluded Models/Groups Dialog */}
      <Dialog open={promptDialogOpen} onOpenChange={setPromptDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[88vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="px-5 py-4 border-b border-border shrink-0">
            <div className="flex items-center justify-between pr-6 flex-wrap gap-2">
              <div>
                <DialogTitle className="text-base flex items-center gap-2">
                  <Settings className="h-4 w-4 text-muted-foreground" />
                  AI 封禁高级规则与提示词配置
                </DialogTitle>
                <DialogDescription className="mt-1">
                  管理可信/恶意 IP 名单、高并发豁免模型与分组，以及自定义大模型研判系统提示词。
                </DialogDescription>
              </div>
              <div className="flex items-center gap-1.5">
                {((aiConfig?.excluded_models?.length || 0) > 0 ||
                  (aiConfig?.excluded_groups?.length || 0) > 0) && (
                  <Badge variant="warning" className="text-[11px] font-normal tabular-nums">
                    排除规则{' '}
                    {(aiConfig?.excluded_models?.length || 0) +
                      (aiConfig?.excluded_groups?.length || 0)}
                  </Badge>
                )}
                {aiConfig?.custom_prompt && (
                  <Badge variant="secondary" className="text-[11px] font-normal">
                    自定义提示词生效中
                  </Badge>
                )}
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto custom-scrollbar min-h-0 p-5 space-y-5">
            {/* IP Whitelist / Blacklist */}
            <div className="rounded-lg border border-border bg-muted/15 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                  系统级 IP 白名单 / 黑名单（注入提示词上下文）
                </h4>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-emerald-600 dark:text-emerald-400">
                      白名单 IP（可信出口，每行一个）
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {whitelistIpsInput.split('\n').filter((s) => s.trim()).length} 个
                    </span>
                  </div>
                  <textarea
                    value={whitelistIpsInput}
                    onChange={(e) => setWhitelistIpsInput(e.target.value)}
                    className="w-full h-24 p-2.5 text-xs font-mono bg-card text-foreground border border-border rounded-md resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder={'192.168.1.100\n10.0.0.1'}
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-red-600 dark:text-red-400">
                      黑名单 IP（高危恶意出口，每行一个）
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {blacklistIpsInput.split('\n').filter((s) => s.trim()).length} 个
                    </span>
                  </div>
                  <textarea
                    value={blacklistIpsInput}
                    onChange={(e) => setBlacklistIpsInput(e.target.value)}
                    className="w-full h-24 p-2.5 text-xs font-mono bg-card text-foreground border border-border rounded-md resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder={'1.2.3.4\n5.6.7.8'}
                  />
                </div>
              </div>
            </div>

            {/* Excluded Models & Groups */}
            <div className="rounded-lg border border-border bg-muted/15 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground" />
                  排除高并发模型 / 分组（如 Embedding、翻译路由）
                  {excludeConfigLoading && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                  )}
                </h4>
              </div>
              <p className="text-xs text-muted-foreground">
                勾选的模型或分组请求不计入风险特征；当用户排除请求占比 ≥ 80% 时自动跳过 AI 审查。
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Models */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground flex items-center gap-1">
                      <Cpu className="h-3.5 w-3.5 text-muted-foreground" />
                      排除模型 ({excludedModelsInput.length})
                    </span>
                    {excludedModelsInput.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExcludedModelsInput([])}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        清空
                      </button>
                    )}
                  </div>
                  <div className="bg-card border border-border rounded-md p-1.5 max-h-36 overflow-y-auto custom-scrollbar space-y-0.5">
                    {availableModelsForExclude.length === 0 ? (
                      <div className="text-xs text-muted-foreground p-3 text-center">
                        {excludeConfigLoading ? '正在加载模型...' : '暂无模型调用数据'}
                      </div>
                    ) : (
                      availableModelsForExclude.map((model) => (
                        <label
                          key={model.model_name}
                          className="flex items-center gap-2 px-2 py-1 rounded hover:bg-muted/50 cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={excludedModelsInput.includes(model.model_name)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setExcludedModelsInput([...excludedModelsInput, model.model_name])
                              } else {
                                setExcludedModelsInput(
                                  excludedModelsInput.filter((m) => m !== model.model_name)
                                )
                              }
                            }}
                            className="rounded border-border accent-primary"
                          />
                          <ModelName
                            model={model.model_name}
                            className="flex-1 font-mono text-foreground"
                            iconClassName="h-3.5 w-3.5"
                          />
                          <span className="text-muted-foreground text-[11px] tabular-nums">
                            {model.requests.toLocaleString('zh-CN')}
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                </div>

                {/* Groups */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground flex items-center gap-1">
                      <Tag className="h-3.5 w-3.5 text-muted-foreground" />
                      排除分组 ({excludedGroupsInput.length})
                    </span>
                    {excludedGroupsInput.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExcludedGroupsInput([])}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        清空
                      </button>
                    )}
                  </div>
                  <div className="bg-card border border-border rounded-md p-1.5 max-h-36 overflow-y-auto custom-scrollbar space-y-0.5">
                    {availableGroups.length === 0 ? (
                      <div className="text-xs text-muted-foreground p-3 text-center">
                        {excludeConfigLoading ? '正在加载分组...' : '暂无分组调用数据'}
                      </div>
                    ) : (
                      availableGroups.map((group) => (
                        <label
                          key={group.group_name}
                          className="flex items-center gap-2 px-2 py-1 rounded hover:bg-muted/50 cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={excludedGroupsInput.includes(group.group_name)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setExcludedGroupsInput([...excludedGroupsInput, group.group_name])
                              } else {
                                setExcludedGroupsInput(
                                  excludedGroupsInput.filter((g) => g !== group.group_name)
                                )
                              }
                            }}
                            className="rounded border-border accent-primary"
                          />
                          <span className="flex-1 truncate font-mono text-foreground">
                            {group.group_name}
                          </span>
                          <span className="text-muted-foreground text-[11px] tabular-nums">
                            {group.requests.toLocaleString('zh-CN')}
                          </span>
                        </label>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Prompt Template Variables Reference */}
            <div className="rounded-lg border border-border bg-muted/15 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-foreground">
                  可用上下文模板变量（要求输出 JSON: should_ban, risk_score, confidence, reason）
                </h4>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 text-[11px] font-mono text-muted-foreground">
                <span>{'{user_id}'} 用户ID</span>
                <span>{'{username}'} 用户名</span>
                <span>{'{user_group}'} 用户组</span>
                <span>{'{total_requests}'} 请求数</span>
                <span>{'{unique_models}'} 模型数</span>
                <span>{'{unique_tokens}'} 令牌数</span>
                <span>{'{unique_ips}'} IP数量</span>
                <span>{'{switch_count}'} IP切换</span>
                <span>{'{rapid_switch_count}'} 快切数</span>
                <span>{'{avg_ip_duration}'} 平均停留</span>
                <span>{'{min_switch_interval}'} 最短间隔</span>
                <span>{'{risk_flags}'} 风险标签</span>
                <span>{'{user_ips}'} 用户IP</span>
                <span>{'{whitelist_ips}'} 白名单IP</span>
                <span>{'{blacklist_ips}'} 黑名单IP</span>
                <span>{'{user_whitelisted_ips}'} 命中白名单</span>
                <span>{'{user_blacklisted_ips}'} 命中黑名单</span>
              </div>
            </div>

            {/* Prompt Editor */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">评估提示词模板</label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetPrompt}
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  恢复系统默认
                </Button>
              </div>
              <textarea
                value={promptContent}
                onChange={(e) => setPromptContent(e.target.value)}
                className="w-full h-72 p-3.5 text-xs font-mono leading-relaxed bg-card text-foreground border border-border rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="输入自定义 AI 风控评估提示词（留空将自动使用系统默认提示词）..."
              />
              <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                <span>字符数: {promptContent.length}</span>
                <span>留空保存即可回退至默认内置提示词</span>
              </div>
            </div>
          </div>

          <DialogFooter className="px-5 py-3.5 border-t border-border flex items-center justify-between">
            <span className="text-[11px] text-muted-foreground hidden sm:inline">
              保存后将在下一次单用户评估或批量巡检时立即生效
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setPromptDialogOpen(false)}
                disabled={promptSaving}
              >
                取消
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => void handleSavePrompt()}
                disabled={promptSaving}
              >
                {promptSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                保存高级配置
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
