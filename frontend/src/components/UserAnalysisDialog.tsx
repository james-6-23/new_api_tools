import React, { useState, useCallback, useEffect, type ReactNode } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from './Toast'
import {
    Loader2, AlertTriangle, ShieldCheck, ShieldBan, ShieldX, ShieldAlert,
    Activity, Globe, Clock, ExternalLink, Copy, RefreshCw, MapPin, Zap, Gauge,
    XCircle, MessageSquareOff, Network, ArrowRight, CalendarCheck, MonitorSmartphone,
    History, Coins, KeyRound, Boxes, Server, Timer,
} from 'lucide-react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Select } from './ui/select'
import { Skeleton } from './ui/skeleton'
import {
    Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter,
} from './ui/dialog'
import {
    Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle,
} from './ui/sheet'
import { cn, isCloudflareIp } from '../lib/utils'
import { ModelIcon, ModelName } from './modelIcons'

// ── 类型定义 ──────────────────────────────────────────

interface IPSwitchAnalysis {
    switch_count: number
    rapid_switch_count: number
    avg_ip_duration: number
    real_switch_count?: number
    dual_stack_switches?: number
    switch_details: Array<{
        time: number
        from_ip: string
        to_ip: string
        interval: number
        is_dual_stack?: boolean
        from_version?: string
        to_version?: string
        from_city?: string
        to_city?: string
        from_country?: string
        to_country?: string
        is_geo_jump?: boolean
        is_same_city?: boolean
    }>
}

interface IPGeoAnalysis {
    geo_available: boolean
    unique_cities: number
    unique_regions: number
    unique_countries: number
    cross_city_switches: number
    same_city_switches: number
    rapid_cross_city_count: number
    unknown_geo_ips?: number
    min_cross_city_interval?: number
    locations?: Array<{
        key: string
        label: string
        country?: string
        country_code?: string
        region?: string
        city?: string
        ip_count: number
        ips?: string[]
    }>
}

export interface UserAnalysis {
    range: { start_time: number; end_time: number; window_seconds: number }
    user: {
        id: number; username: string; display_name?: string | null; email?: string | null
        status: number; group?: string | null; remark?: string | null
        in_whitelist?: boolean; linux_do_id?: string | null
    }
    summary: {
        total_requests: number; success_requests: number; failure_requests: number
        quota_used: number; prompt_tokens: number; completion_tokens: number
        avg_use_time: number; unique_ips: number; unique_tokens: number
        unique_models: number; unique_channels: number; empty_count: number
        failure_rate: number; empty_rate: number
    }
    risk: {
        requests_per_minute: number; avg_quota_per_request?: number
        risk_flags: string[]; ip_switch_analysis?: IPSwitchAnalysis
        ip_geo_analysis?: IPGeoAnalysis
        checkin_analysis?: {
            checkin_count: number
            total_quota_awarded: number
            requests_per_checkin: number
        }
    }
    top_models: Array<{ model_name: string; requests: number }>
    top_channels?: Array<{ channel_id: number; channel_name: string; requests: number; quota_used: number }>
    top_ips: Array<{
        ip: string; requests: number
        city?: string; region?: string; country?: string; country_code?: string; geo_label?: string
    }>
    recent_logs?: Array<{
        id: number; created_at: number; type: number; model_name: string
        quota: number; prompt_tokens: number; completion_tokens: number
        use_time: number; ip: string; channel_name: string; token_name: string
        upstream_request_id?: string
    }>
    user_sessions?: {
        supported: boolean
        active_count: number
        unique_ips: number
        items: Array<{
            sid_short: string
            status: string
            login_method: string
            ip: string
            geo_label?: string
            user_agent?: string
            device_summary: string
            created_at: number
            last_active_at: number
            expires_at: number
            revoked_at?: number
            revoked_reason?: string
        }>
    } | null
}

// ── 常量 ──────────────────────────────────────────────

export const RISK_FLAG_LABELS: Record<string, string> = {
    'HIGH_RPM': '请求频率过高',
    'MANY_IPS': '多IP访问',
    'MANY_CITIES': '多城市访问',
    'GEO_JUMP': '跨城跳跃',
    'CROSS_BORDER': '跨境访问',
    'HIGH_FAILURE_RATE': '失败率过高',
    'HIGH_EMPTY_RATE': '空回复率过高',
    'IP_RAPID_SWITCH': 'IP快速切换',
    'IP_HOPPING': 'IP跳动异常',
    'CHECKIN_ANOMALY': '签到刷额度异常',
}

export const BAN_REASONS = [
    { value: '', label: '请选择封禁原因' },
    { value: '请求频率过高 (HIGH_RPM)', label: '请求频率过高 (HIGH_RPM)' },
    { value: '多 IP 访问异常 (MANY_IPS)', label: '多 IP 访问异常 (MANY_IPS)' },
    { value: '多城市访问 (MANY_CITIES)', label: '多城市访问 (MANY_CITIES)' },
    { value: '跨城跳跃 (GEO_JUMP)', label: '跨城跳跃 (GEO_JUMP)' },
    { value: '跨境访问 (CROSS_BORDER)', label: '跨境访问 (CROSS_BORDER)' },
    { value: '失败率过高 (HIGH_FAILURE_RATE)', label: '失败率过高 (HIGH_FAILURE_RATE)' },
    { value: '空回复率过高 (HIGH_EMPTY_RATE)', label: '空回复率过高 (HIGH_EMPTY_RATE)' },
    { value: 'IP快速切换 (IP_RAPID_SWITCH)', label: 'IP快速切换 (IP_RAPID_SWITCH)' },
    { value: 'IP跳动异常 (IP_HOPPING)', label: 'IP跳动异常 (IP_HOPPING)' },
    { value: '签到刷额度异常 (CHECKIN_ANOMALY)', label: '签到刷额度异常 (CHECKIN_ANOMALY)' },
    { value: '账号共享嫌疑', label: '账号共享嫌疑' },
    { value: '令牌泄露风险', label: '令牌泄露风险' },
    { value: '滥用 API 资源', label: '滥用 API 资源' },
    { value: '违反使用条款', label: '违反使用条款' },
]

export const UNBAN_REASONS = [
    { value: '', label: '请选择解封原因' },
    { value: '误封解除', label: '误封解除' },
    { value: '用户申诉通过', label: '用户申诉通过' },
    { value: '风险已排除', label: '风险已排除' },
    { value: '账号核实完成', label: '账号核实完成' },
    { value: '临时解封观察', label: '临时解封观察' },
]

const WINDOW_LABELS: Record<string, string> = {
    '1h': '1小时', '3h': '3小时', '6h': '6小时', '12h': '12小时',
    '24h': '24小时', '3d': '3天', '7d': '7天',
}

// ── 工具函数 ──────────────────────────────────────────

function formatAnalysisNumber(n: number) {
    return n?.toLocaleString('zh-CN') ?? '0'
}

function formatTime(ts: number): string {
    if (!ts) return '-'
    const d = new Date(ts * 1000)
    return d.toLocaleString('zh-CN', {
        month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    })
}

function formatCompact(n: number): string {
    if (!n) return '0'
    if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`
    if (n >= 1e4) return `${(n / 1e3).toFixed(1)}K`
    return n.toLocaleString('zh-CN')
}

/** logs.use_time 单位为秒 */
function formatSeconds(sec: number): string {
    if (!sec || sec <= 0) return '0s'
    if (sec < 60) return `${Number.isInteger(sec) ? sec : sec.toFixed(1)}s`
    return `${Math.floor(sec / 60)}m${Math.round(sec % 60)}s`
}

async function copyToClipboard(text: string) {
    if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text)
        return
    }
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-9999px'
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    document.body.removeChild(ta)
}

// ── 展示组件 ──────────────────────────────────────────

type Tone = 'default' | 'danger' | 'warning' | 'success' | 'info'

const TONE_TILE: Record<Tone, string> = {
    default: 'border-border/70 bg-muted/30',
    danger: 'border-rose-500/30 bg-rose-500/[0.06]',
    warning: 'border-amber-500/30 bg-amber-500/[0.07]',
    success: 'border-emerald-500/25 bg-emerald-500/[0.05]',
    info: 'border-sky-500/25 bg-sky-500/[0.06]',
}

const TONE_TEXT: Record<Tone, string> = {
    default: 'text-foreground',
    danger: 'text-rose-600 dark:text-rose-400',
    warning: 'text-amber-600 dark:text-amber-400',
    success: 'text-emerald-600 dark:text-emerald-400',
    info: 'text-sky-600 dark:text-sky-400',
}

const TONE_BAR: Record<Tone, string> = {
    default: 'bg-muted-foreground/40',
    danger: 'bg-rose-500',
    warning: 'bg-amber-500',
    success: 'bg-emerald-500',
    info: 'bg-sky-500',
}

const rateTone = (rate: number, warn: number, danger: number): Tone =>
    rate >= danger ? 'danger' : rate >= warn ? 'warning' : 'default'

const AVATAR_TONES = [
    'from-sky-500 to-indigo-500',
    'from-violet-500 to-fuchsia-500',
    'from-emerald-500 to-teal-500',
    'from-amber-500 to-orange-500',
    'from-rose-500 to-pink-500',
    'from-cyan-500 to-blue-500',
]

function Section({
    icon: Icon, title, badges, aside, children, className,
}: {
    icon?: React.ElementType; title: ReactNode; badges?: ReactNode; aside?: ReactNode
    children: ReactNode; className?: string
}) {
    return (
        <section className={cn('rounded-xl border border-border/80 bg-card p-4 shadow-sm', className)}>
            <div className="mb-3 flex items-center justify-between gap-2">
                <h4 className="flex min-w-0 flex-wrap items-center gap-2 text-[13px] font-semibold text-foreground">
                    {Icon && (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                            <Icon className="h-3.5 w-3.5" />
                        </span>
                    )}
                    {title}
                    {badges}
                </h4>
                {aside}
            </div>
            {children}
        </section>
    )
}

function MiniStat({ label, value, tone = 'default', hint }: { label: string; value: ReactNode; tone?: Tone; hint?: string }) {
    return (
        <div className={cn('rounded-lg border px-3 py-2', TONE_TILE[tone])} title={hint}>
            <div className="text-[11px] text-muted-foreground">{label}</div>
            <div className={cn('mt-0.5 text-lg font-semibold leading-tight tabular-nums', TONE_TEXT[tone])}>{value}</div>
        </div>
    )
}

function KpiCard({
    icon: Icon, label, value, sub, tone = 'default', percent,
}: {
    icon: React.ElementType; label: string; value: ReactNode; sub?: ReactNode; tone?: Tone; percent?: number
}) {
    return (
        <div className={cn('rounded-xl border bg-card p-3.5 shadow-sm', tone === 'default' ? 'border-border/80' : TONE_TILE[tone])}>
            <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>{label}</span>
                <Icon className={cn('h-3.5 w-3.5', tone === 'default' ? 'text-muted-foreground/60' : TONE_TEXT[tone])} />
            </div>
            <div className={cn('mt-2 text-[22px] font-bold leading-none tabular-nums', TONE_TEXT[tone])}>{value}</div>
            {percent !== undefined && (
                <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-muted">
                    <div className={cn('h-full rounded-full transition-all duration-500', TONE_BAR[tone])} style={{ width: `${Math.min(100, Math.max(0, percent))}%` }} />
                </div>
            )}
            {sub && <div className="mt-2 truncate text-[11px] text-muted-foreground">{sub}</div>}
        </div>
    )
}

function RankRow({
    rank, label, extra, count, percent, barClass, onCopy,
}: {
    rank: number; label: ReactNode; extra?: ReactNode; count: number; percent: number; barClass: string; onCopy?: () => void
}) {
    return (
        <div className="group/rank">
            <div className="flex items-center gap-2 text-xs">
                <span className={cn(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded text-[10px] font-semibold tabular-nums',
                    rank === 1 ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'
                )}>
                    {rank}
                </span>
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    {label}
                    {extra}
                    {onCopy && (
                        <button
                            type="button"
                            onClick={onCopy}
                            className="shrink-0 rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover/rank:opacity-100"
                            title="复制"
                            aria-label="复制"
                        >
                            <Copy className="h-3 w-3" />
                        </button>
                    )}
                </div>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                    {formatAnalysisNumber(count)}
                    <span className="ml-1 text-[10px] text-muted-foreground/70">{percent.toFixed(0)}%</span>
                </span>
            </div>
            <div className="ml-6 mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={cn('h-full rounded-full transition-all duration-500', barClass)} style={{ width: `${Math.min(100, percent)}%` }} />
            </div>
        </div>
    )
}

function CfTag() {
    return <span className="shrink-0 rounded border border-orange-500/30 bg-orange-500/10 px-1 text-[9px] font-bold text-orange-600 dark:text-orange-300">CF</span>
}

function IpVersionTag({ version }: { version?: string }) {
    if (!version) return null
    return (
        <span className={cn(
            'rounded px-1 py-px text-[10px]',
            version === 'v6' ? 'bg-violet-500/10 text-violet-600 dark:text-violet-300' : 'bg-muted text-muted-foreground'
        )}>
            {version}
        </span>
    )
}

function AnalysisSkeleton() {
    return (
        <div className="space-y-4">
            <Skeleton className="h-14 w-full rounded-xl" />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[104px] rounded-xl" />)}
            </div>
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-36 w-full rounded-xl" />
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Skeleton className="h-40 rounded-xl" />
                <Skeleton className="h-40 rounded-xl" />
            </div>
        </div>
    )
}

// ── Props ─────────────────────────────────────────────

export interface UserAnalysisDialogProps {
    /** 弹窗开关 */
    open: boolean
    onOpenChange: (open: boolean) => void
    /** 用户基本信息 */
    userId: number
    username: string
    /** 来源标识用于 ban context */
    source: 'ip_lookup' | 'user_management' | 'risk_center'
    /** 额外 context 信息，会合并到 ban/unban 请求的 context 中 */
    contextData?: Record<string, unknown>
    /** 是否显示最近轨迹表格（默认 true） */
    showRecentLogs?: boolean
    /** 是否显示 IP 切换分析（默认 true） */
    showIPSwitchAnalysis?: boolean
    /** Header 区域额外内容 */
    headerExtra?: ReactNode
    /** 封禁/解封后回调 */
    onBanned?: () => void
    onUnbanned?: () => void
    /** 白名单变更后回调 */
    onWhitelistChanged?: () => void
    /** body 区域底部额外内容（例如 UserManagement 的邀请用户） */
    renderExtra?: (analysis: UserAnalysis) => ReactNode
    /** 查询截止时间戳（秒），用于查看某一时间点前的分析数据 */
    endTime?: number
    /** 初始时间窗口，默认 '24h' */
    initialWindow?: string
    /** 隐藏时间窗口选择器 */
    hideWindowSelector?: boolean
}

export function UserAnalysisDialog({
    open, onOpenChange,
    userId, username,
    source, contextData,
    showRecentLogs = true,
    showIPSwitchAnalysis = true,
    headerExtra,
    onBanned, onUnbanned, onWhitelistChanged,
    renderExtra,
    endTime,
    initialWindow,
    hideWindowSelector,
}: UserAnalysisDialogProps) {
    const { token } = useAuth()
    const { showToast } = useToast()

    const apiUrl = import.meta.env.VITE_API_URL || ''
    const getAuthHeaders = useCallback(() => ({
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
    }), [token])

    // ── State ──
    const [analysisWindow, setAnalysisWindow] = useState<string>(initialWindow || '24h')
    const [analysis, setAnalysis] = useState<UserAnalysis | null>(null)
    const [analysisLoading, setAnalysisLoading] = useState(false)
    const [linuxDoLookupLoading, setLinuxDoLookupLoading] = useState<string | null>(null)
    const [mutating, setMutating] = useState(false)
    const [banConfirmDialog, setBanConfirmDialog] = useState<{
        open: boolean
        type: 'ban' | 'unban'
        userId: number
        username: string
        displayName?: string
        reason: string
        disableTokens: boolean
        enableTokens: boolean
    }>({ open: false, type: 'ban', userId: 0, username: '', reason: '', disableTokens: true, enableTokens: false })

    // ── 获取分析数据 ──
    const fetchUserAnalysis = useCallback(async () => {
        if (!userId || !open) return
        setAnalysisLoading(true)
        try {
            const endTimeParam = endTime ? `&end_time=${endTime}` : ''
            const response = await fetch(
                `${apiUrl}/api/risk/users/${userId}/analysis?window=${analysisWindow}${endTimeParam}`,
                { headers: getAuthHeaders() }
            )
            const res = await response.json()
            if (res.success) {
                setAnalysis(res.data)
            } else {
                showToast('error', res.message || '加载分析失败')
            }
        } catch (e) {
            console.error('Failed to fetch user analysis:', e)
            showToast('error', '加载分析失败')
        } finally {
            setAnalysisLoading(false)
        }
    }, [apiUrl, getAuthHeaders, userId, analysisWindow, open, showToast, endTime])

    // Reset window when dialog opens with a new initialWindow
    useEffect(() => {
        if (open && initialWindow) {
            setAnalysisWindow(initialWindow)
        }
    }, [open, userId, initialWindow])

    useEffect(() => {
        if (open && userId) {
            setAnalysis(null)
            fetchUserAnalysis()
        }
    }, [open, userId, analysisWindow, fetchUserAnalysis])

    // ── 白名单操作 ──
    const addToWhitelist = async (uid: number) => {
        try {
            const response = await fetch(`${apiUrl}/api/ai-ban/whitelist/add`, {
                method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ user_id: uid }),
            })
            const res = await response.json()
            if (res.success) {
                showToast('success', '已添加到白名单')
                setAnalysis(prev => prev && prev.user.id === uid ? { ...prev, user: { ...prev.user, in_whitelist: true } } : prev)
                onWhitelistChanged?.()
            } else {
                showToast('error', res.message || '添加失败')
            }
        } catch (e) {
            console.error('Failed to add to whitelist:', e)
            showToast('error', '添加失败')
        }
    }

    const removeFromWhitelist = async (uid: number) => {
        try {
            const response = await fetch(`${apiUrl}/api/ai-ban/whitelist/remove`, {
                method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ user_id: uid }),
            })
            const res = await response.json()
            if (res.success) {
                showToast('success', '已从白名单移除')
                setAnalysis(prev => prev && prev.user.id === uid ? { ...prev, user: { ...prev.user, in_whitelist: false } } : prev)
                onWhitelistChanged?.()
            } else {
                showToast('error', res.message || '移除失败')
            }
        } catch (e) {
            console.error('Failed to remove from whitelist:', e)
            showToast('error', '移除失败')
        }
    }

    // ── Linux.do 查询 ──
    const handleLinuxDoLookup = async (lid: string) => {
        if (!lid || linuxDoLookupLoading) return
        setLinuxDoLookupLoading(lid)
        try {
            const res = await fetch(`${apiUrl}/api/linuxdo/lookup/${encodeURIComponent(lid)}`, { headers: getAuthHeaders() })
            const data = await res.json()
            if (data.success && data.data?.profile_url) {
                globalThis.open(data.data.profile_url, '_blank')
            } else if (data.error_type === 'rate_limit') {
                showToast('error', data.message || `请求被限速，请等待 ${data.wait_seconds || '?'} 秒后重试`)
            } else if (data.fallback_url) {
                globalThis.open(data.fallback_url, '_blank')
                showToast('info', '服务器查询失败，已在新标签页打开 Linux.do 证书页面')
            } else {
                showToast('error', data.message || '查询 Linux.do 用户名失败')
            }
        } catch {
            showToast('error', '查询 Linux.do 用户名失败')
        }
        finally { setLinuxDoLookupLoading(null) }
    }

    // ── 封禁/解封 API ──
    const handleBanConfirm = async () => {
        setMutating(true)
        const isBan = banConfirmDialog.type === 'ban'
        const endpoint = isBan ? 'ban' : 'unban'
        try {
            const response = await fetch(`${apiUrl}/api/users/${banConfirmDialog.userId}/${endpoint}`, {
                method: 'POST',
                headers: getAuthHeaders(),
                body: JSON.stringify({
                    reason: banConfirmDialog.reason || null,
                    ...(isBan
                        ? { disable_tokens: banConfirmDialog.disableTokens }
                        : { enable_tokens: banConfirmDialog.enableTokens }),
                    context: { source, ...contextData },
                }),
            })
            const res = await response.json()
            if (res.success) {
                showToast('success', res.message || (isBan ? '已封禁' : '已解封'))
                setBanConfirmDialog(prev => ({ ...prev, open: false }))
                onOpenChange(false)
                if (isBan) onBanned?.()
                else onUnbanned?.()
            } else {
                showToast('error', res.message || (isBan ? '封禁失败' : '解封失败'))
            }
        } catch (e) {
            console.error(`Failed to ${endpoint} user:`, e)
            showToast('error', isBan ? '封禁失败' : '解封失败')
        } finally {
            setMutating(false)
        }
    }

    const handleCopy = async (text: string, label: string) => {
        try {
            await copyToClipboard(text)
            showToast('success', `${label}已复制`)
        } catch {
            showToast('error', '复制失败')
        }
    }

    const geo = analysis?.risk.ip_geo_analysis
    const ipSwitch = analysis?.risk.ip_switch_analysis
    const riskFlags = analysis?.risk.risk_flags ?? []
    const displayName = analysis?.user.display_name || username
    const avatarTone = AVATAR_TONES[Math.abs(userId) % AVATAR_TONES.length]
    const isBanned = analysis?.user.status === 2
    const switchAbnormal = !!ipSwitch && (
        ipSwitch.rapid_switch_count >= 3 ||
        (ipSwitch.avg_ip_duration < 30 && (ipSwitch.real_switch_count ?? ipSwitch.switch_count) >= 3)
    )

    return (
        <>
            <Sheet open={open} onOpenChange={onOpenChange}>
                <SheetContent side="right" className="sm:max-w-[720px] w-full flex flex-col p-0 gap-0 overflow-hidden">
                    {/* ── Header ── */}
                    <SheetHeader className="relative flex-shrink-0 space-y-0 border-b border-border bg-card px-5 pb-3.5 pt-4 text-left">
                        <div className="flex items-start gap-3 pr-8">
                            <div className={cn(
                                'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-base font-bold uppercase text-white shadow-sm',
                                avatarTone
                            )}>
                                {(displayName.trim()[0] || '#').toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                                <SheetTitle className="flex flex-wrap items-center gap-2 text-base font-semibold leading-tight">
                                    <span className="truncate">{displayName}</span>
                                    {analysis && (
                                        isBanned ? (
                                            <Badge variant="destructive" className="gap-1 px-2 py-0"><ShieldBan className="h-3 w-3" />已禁用</Badge>
                                        ) : (
                                            <Badge variant="success" className="gap-1 px-2 py-0"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />正常</Badge>
                                        )
                                    )}
                                    {analysis?.user.in_whitelist && (
                                        <Badge variant="outline" className="gap-1 border-sky-500/30 bg-sky-500/10 px-2 py-0 text-sky-700 dark:text-sky-300">
                                            <ShieldCheck className="h-3 w-3" />白名单
                                        </Badge>
                                    )}
                                </SheetTitle>
                                <SheetDescription asChild>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                        {analysis?.user.display_name && analysis.user.display_name !== username && (
                                            <span className="font-mono">@{username}</span>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => handleCopy(String(userId), '用户 ID')}
                                            className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-1.5 py-0.5 font-mono tabular-nums hover:border-foreground/30 hover:text-foreground transition-colors"
                                            title="复制用户 ID"
                                        >
                                            ID {userId}
                                            <Copy className="h-2.5 w-2.5" />
                                        </button>
                                        {analysis?.user.group && (
                                            <span className="rounded-md border border-border bg-muted/40 px-1.5 py-0.5">分组 {analysis.user.group}</span>
                                        )}
                                        {analysis?.user.email && (
                                            <span className="max-w-[200px] truncate" title={analysis.user.email}>{analysis.user.email}</span>
                                        )}
                                        {headerExtra}
                                        {analysis?.user?.linux_do_id && (
                                            <button
                                                type="button"
                                                onClick={() => handleLinuxDoLookup(analysis.user.linux_do_id!)}
                                                disabled={linuxDoLookupLoading === analysis.user.linux_do_id}
                                                className="inline-flex items-center gap-1 rounded-md border border-orange-500/30 bg-orange-500/10 px-1.5 py-0.5 font-medium text-orange-700 transition-colors hover:bg-orange-500/15 disabled:opacity-50 dark:text-orange-300"
                                                title="点击查看 Linux.do 用户主页"
                                            >
                                                <img src="https://linux.do/uploads/default/optimized/3X/9/d/9dd49731091ce8656e94433a26a3ef36062b3994_2_32x32.png" alt="L" className="h-3 w-3 rounded-sm" />
                                                {linuxDoLookupLoading === analysis.user.linux_do_id ? '查询中...' : `Linux.do ${analysis.user.linux_do_id}`}
                                                <ExternalLink className="h-2.5 w-2.5" />
                                            </button>
                                        )}
                                    </div>
                                </SheetDescription>
                            </div>
                        </div>

                        {/* 时间窗口 + 刷新 */}
                        <div className="mt-3 flex items-center justify-between gap-2">
                            {!hideWindowSelector ? (
                                <div className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5" role="tablist" aria-label="分析时间窗口">
                                    {Object.entries(WINDOW_LABELS).map(([key, label]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            role="tab"
                                            aria-selected={analysisWindow === key}
                                            onClick={() => setAnalysisWindow(key)}
                                            disabled={analysisLoading}
                                            title={`近 ${label}`}
                                            className={cn(
                                                'h-6 whitespace-nowrap rounded-md px-2.5 text-[11px] font-medium tabular-nums transition-colors disabled:cursor-wait',
                                                analysisWindow === key
                                                    ? 'bg-card text-foreground shadow-sm ring-1 ring-border'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            )}
                                        >
                                            {key}
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <span className="text-[11px] text-muted-foreground">窗口 {WINDOW_LABELS[analysisWindow] || analysisWindow}</span>
                            )}
                            <div className="flex shrink-0 items-center gap-2 text-[11px] text-muted-foreground">
                                {analysis && (
                                    <span className="hidden tabular-nums sm:inline" title="统计区间">
                                        {formatTime(analysis.range.start_time)} → {formatTime(analysis.range.end_time)}
                                    </span>
                                )}
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => fetchUserAnalysis()}
                                    disabled={analysisLoading}
                                    className="h-7 w-7 p-0"
                                    title="刷新"
                                    aria-label="刷新"
                                >
                                    <RefreshCw className={cn('h-3.5 w-3.5', analysisLoading && 'animate-spin')} />
                                </Button>
                            </div>
                        </div>
                    </SheetHeader>

                    {/* ── Body ── */}
                    <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 p-4 sm:p-5">
                        {analysisLoading && !analysis ? (
                            <AnalysisSkeleton />
                        ) : analysis ? (
                            <div className={cn('space-y-4 transition-opacity', analysisLoading && 'pointer-events-none opacity-60')}>
                                {/* 风险结论 */}
                                <div className={cn(
                                    'flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between',
                                    riskFlags.length > 0
                                        ? 'border-rose-500/30 bg-rose-500/[0.06]'
                                        : 'border-emerald-500/25 bg-emerald-500/[0.05]'
                                )}>
                                    <div className="flex min-w-0 items-start gap-2.5">
                                        <div className={cn(
                                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                            riskFlags.length > 0 ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400' : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                        )}>
                                            {riskFlags.length > 0 ? <ShieldAlert className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
                                        </div>
                                        <div className="min-w-0">
                                            <div className={cn('text-sm font-semibold', riskFlags.length > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300')}>
                                                {riskFlags.length > 0 ? `发现 ${riskFlags.length} 项风险信号` : '未发现明显异常'}
                                            </div>
                                            {riskFlags.length > 0 ? (
                                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                                    {riskFlags.map((f) => (
                                                        <span key={f} className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-card px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300" title={f}>
                                                            <AlertTriangle className="h-3 w-3" />
                                                            {RISK_FLAG_LABELS[f] || f}
                                                        </span>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="mt-0.5 text-[11px] text-muted-foreground">请求频率、失败率、IP 与地理分布均在正常范围内</div>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-4 border-t border-border/60 pt-2.5 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                                        <div title="平均每分钟请求数">
                                            <div className="flex items-center gap-1 text-[10px] text-muted-foreground"><Gauge className="h-3 w-3" />RPM</div>
                                            <div className="text-sm font-semibold tabular-nums">{analysis.risk.requests_per_minute.toFixed(1)}</div>
                                        </div>
                                        <div title="平均每次请求消耗额度">
                                            <div className="flex items-center gap-1 text-[10px] text-muted-foreground"><Coins className="h-3 w-3" />均额</div>
                                            <div className="text-sm font-semibold tabular-nums">${((analysis.risk.avg_quota_per_request || 0) / 500000).toFixed(4)}</div>
                                        </div>
                                    </div>
                                </div>

                                {/* 核心指标 */}
                                <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                                    <KpiCard
                                        icon={Activity}
                                        label="请求总数"
                                        value={formatAnalysisNumber(analysis.summary.total_requests)}
                                        sub={
                                            <>
                                                <span className="text-emerald-600 dark:text-emerald-400">成功 {formatAnalysisNumber(analysis.summary.success_requests)}</span>
                                                <span className="mx-1 text-muted-foreground/50">·</span>
                                                <span className={analysis.summary.failure_requests > 0 ? 'text-rose-600 dark:text-rose-400' : ''}>失败 {formatAnalysisNumber(analysis.summary.failure_requests)}</span>
                                            </>
                                        }
                                    />
                                    <KpiCard
                                        icon={XCircle}
                                        label="失败率"
                                        value={`${(analysis.summary.failure_rate * 100).toFixed(1)}%`}
                                        tone={rateTone(analysis.summary.failure_rate, 0.2, 0.5)}
                                        percent={analysis.summary.failure_rate * 100}
                                        sub={`${formatAnalysisNumber(analysis.summary.failure_requests)} 次失败`}
                                    />
                                    <KpiCard
                                        icon={MessageSquareOff}
                                        label="空回复率"
                                        value={`${(analysis.summary.empty_rate * 100).toFixed(1)}%`}
                                        tone={analysis.summary.empty_rate >= 0.5 ? 'warning' : 'default'}
                                        percent={analysis.summary.empty_rate * 100}
                                        sub={`${formatAnalysisNumber(analysis.summary.empty_count)} 次空回复`}
                                    />
                                    <KpiCard
                                        icon={Network}
                                        label="IP 来源"
                                        value={formatAnalysisNumber(analysis.summary.unique_ips)}
                                        tone={riskFlags.includes('MANY_IPS') ? 'danger' : 'default'}
                                        sub={geo?.geo_available
                                            ? `${geo.unique_cities} 个城市${geo.unique_countries > 1 ? ` · ${geo.unique_countries} 个国家` : ''}`
                                            : '独立 IP 数'}
                                    />
                                </div>

                                {/* 用量概览 */}
                                <div className="grid grid-cols-3 divide-x divide-border/70 rounded-xl border border-border/80 bg-card shadow-sm sm:grid-cols-6">
                                    {[
                                        { icon: Coins, label: '消耗额度', value: `$${(analysis.summary.quota_used / 500000).toFixed(2)}` },
                                        { icon: ArrowRight, label: '输入 Tokens', value: formatCompact(analysis.summary.prompt_tokens) },
                                        { icon: ArrowRight, label: '输出 Tokens', value: formatCompact(analysis.summary.completion_tokens), flip: true },
                                        { icon: Timer, label: '平均耗时', value: formatSeconds(analysis.summary.avg_use_time) },
                                        { icon: KeyRound, label: '令牌 / 模型', value: `${analysis.summary.unique_tokens} / ${analysis.summary.unique_models}` },
                                        { icon: Server, label: '渠道数', value: analysis.summary.unique_channels },
                                    ].map((item, idx) => (
                                        <div key={item.label} className={cn('px-3 py-2.5', idx >= 3 && 'border-t border-border/70 sm:border-t-0')}>
                                            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                                                <item.icon className={cn('h-3 w-3', item.flip && 'rotate-180')} />
                                                {item.label}
                                            </div>
                                            <div className="mt-0.5 truncate text-[13px] font-semibold tabular-nums">{item.value}</div>
                                        </div>
                                    ))}
                                </div>

                                {/* 地理分布 */}
                                {geo?.geo_available && (
                                    <Section
                                        icon={Globe}
                                        title="地理分布"
                                        badges={
                                            <>
                                                {geo.unique_cities <= 1 && analysis.summary.unique_ips > 5 && (
                                                    <Badge variant="success" className="px-1.5 py-0 text-[10px] font-normal">同城 IP 抖动（一般不风控）</Badge>
                                                )}
                                                {(geo.cross_city_switches > 0 || geo.unique_cities >= 2) && (
                                                    <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">存在跨城</Badge>
                                                )}
                                            </>
                                        }
                                    >
                                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                            <MiniStat label="城市数" value={geo.unique_cities} tone={geo.unique_cities >= 3 ? 'warning' : 'default'} />
                                            <MiniStat label="国家数" value={geo.unique_countries} tone={geo.unique_countries > 1 ? 'warning' : 'default'} />
                                            <MiniStat label="跨城切换" value={geo.cross_city_switches} tone={geo.cross_city_switches > 0 ? 'danger' : 'default'} />
                                            <MiniStat label="同城切换" value={geo.same_city_switches} tone={geo.same_city_switches > 0 ? 'success' : 'default'} />
                                        </div>
                                        {(geo.locations?.length ?? 0) > 0 && (
                                            <div className="mt-3 flex flex-wrap gap-1.5">
                                                {geo.locations!.slice(0, 8).map((loc) => (
                                                    <span
                                                        key={loc.key}
                                                        className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 py-0.5 pl-1.5 pr-2 text-[11px]"
                                                        title={loc.ips?.join('\n')}
                                                    >
                                                        <MapPin className="h-3 w-3 text-primary/70" />
                                                        {loc.label || loc.key}
                                                        <span className="tabular-nums text-muted-foreground">· {loc.ip_count} IP</span>
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </Section>
                                )}

                                {/* 模型偏好 / 来源 IP */}
                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                    <Section icon={Boxes} title="模型偏好" badges={<span className="text-[11px] font-normal text-muted-foreground">Top 5</span>}>
                                        {analysis.top_models.length ? (
                                            <div className="space-y-3">
                                                {analysis.top_models.slice(0, 5).map((m, idx) => {
                                                    const pct = analysis.summary.total_requests ? (m.requests / analysis.summary.total_requests) * 100 : 0
                                                    return (
                                                        <RankRow
                                                            key={m.model_name}
                                                            rank={idx + 1}
                                                            label={<ModelName model={m.model_name} textClassName="font-medium" />}
                                                            count={m.requests}
                                                            percent={pct}
                                                            barClass="bg-gradient-to-r from-indigo-500 to-violet-500"
                                                            onCopy={() => handleCopy(m.model_name, '模型名')}
                                                        />
                                                    )
                                                })}
                                            </div>
                                        ) : <div className="py-6 text-center text-xs text-muted-foreground">暂无数据</div>}
                                    </Section>

                                    <Section icon={Network} title="来源 IP" badges={<span className="text-[11px] font-normal text-muted-foreground">Top 5</span>}>
                                        {analysis.top_ips.length ? (
                                            <div className="space-y-3">
                                                {analysis.top_ips.slice(0, 5).map((ipItem, idx) => {
                                                    const pct = analysis.summary.total_requests ? (ipItem.requests / analysis.summary.total_requests) * 100 : 0
                                                    return (
                                                        <RankRow
                                                            key={ipItem.ip}
                                                            rank={idx + 1}
                                                            label={<span className="truncate font-mono font-medium" title={ipItem.ip}>{ipItem.ip}</span>}
                                                            extra={
                                                                <>
                                                                    {isCloudflareIp(ipItem.ip) && <CfTag />}
                                                                    {ipItem.geo_label && (
                                                                        <span className="min-w-0 truncate text-[10px] text-muted-foreground" title={ipItem.geo_label}>{ipItem.geo_label}</span>
                                                                    )}
                                                                </>
                                                            }
                                                            count={ipItem.requests}
                                                            percent={pct}
                                                            barClass="bg-gradient-to-r from-sky-500 to-cyan-400"
                                                            onCopy={() => handleCopy(ipItem.ip, 'IP')}
                                                        />
                                                    )
                                                })}
                                            </div>
                                        ) : <div className="py-6 text-center text-xs text-muted-foreground">暂无数据</div>}
                                    </Section>
                                </div>

                                {/* IP 切换分析 */}
                                {showIPSwitchAnalysis && ipSwitch && ipSwitch.switch_count > 0 && (
                                    <Section
                                        icon={ArrowRight}
                                        title="IP 切换分析"
                                        badges={
                                            <>
                                                {switchAbnormal && <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">异常</Badge>}
                                                {(ipSwitch.dual_stack_switches ?? 0) > 0 && (
                                                    <Badge variant="outline" className="border-sky-500/30 bg-sky-500/10 px-1.5 py-0 text-[10px] text-sky-700 dark:text-sky-300">双栈用户</Badge>
                                                )}
                                            </>
                                        }
                                        aside={
                                            <div className="hidden items-center gap-2 text-[10px] text-muted-foreground sm:flex">
                                                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-500" />双栈</span>
                                                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" />同城</span>
                                                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" />跨城/快速</span>
                                            </div>
                                        }
                                    >
                                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                            <MiniStat label="真实切换" value={ipSwitch.real_switch_count ?? ipSwitch.switch_count} />
                                            <MiniStat label="双栈切换" value={ipSwitch.dual_stack_switches ?? 0} tone={(ipSwitch.dual_stack_switches ?? 0) > 0 ? 'info' : 'default'} />
                                            <MiniStat label="快速切换" value={ipSwitch.rapid_switch_count} tone={ipSwitch.rapid_switch_count >= 3 ? 'danger' : 'default'} hint="间隔 ≤ 60 秒的切换" />
                                            <MiniStat
                                                label="平均停留"
                                                value={formatSeconds(ipSwitch.avg_ip_duration)}
                                                tone={ipSwitch.avg_ip_duration < 30 && (ipSwitch.real_switch_count ?? ipSwitch.switch_count) >= 3 ? 'danger' : 'default'}
                                            />
                                        </div>

                                        {ipSwitch.switch_details.length > 0 && (
                                            <div className="mt-3 max-h-[260px] overflow-y-auto rounded-lg border border-border/70">
                                                {ipSwitch.switch_details.slice(-12).reverse().map((detail, idx) => {
                                                    const kind = detail.is_dual_stack ? 'dual' : detail.is_geo_jump ? 'jump' : detail.is_same_city ? 'same' : detail.interval <= 60 ? 'rapid' : 'normal'
                                                    const accent = {
                                                        dual: 'before:bg-sky-500',
                                                        jump: 'before:bg-rose-500',
                                                        same: 'before:bg-emerald-500',
                                                        rapid: 'before:bg-rose-500',
                                                        normal: 'before:bg-border',
                                                    }[kind]
                                                    return (
                                                        <div
                                                            key={idx}
                                                            className={cn(
                                                                'relative flex items-center gap-2 border-b border-border/60 py-2 pl-4 pr-3 text-xs last:border-b-0 hover:bg-muted/40',
                                                                'before:absolute before:inset-y-1.5 before:left-1.5 before:w-0.5 before:rounded-full',
                                                                accent
                                                            )}
                                                        >
                                                            <div className="w-[104px] shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{formatTime(detail.time)}</div>
                                                            <div className="flex min-w-0 flex-1 items-center gap-2">
                                                                <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                                                                    <div className="flex max-w-full items-center gap-1">
                                                                        <code className="truncate font-mono text-[11px] text-foreground">{detail.from_ip}</code>
                                                                        {isCloudflareIp(detail.from_ip) && <CfTag />}
                                                                        <IpVersionTag version={detail.from_version} />
                                                                    </div>
                                                                    {detail.from_city && <span className="max-w-full truncate text-[10px] text-muted-foreground">{detail.from_city}</span>}
                                                                </div>
                                                                <ArrowRight className={cn('h-3.5 w-3.5 shrink-0', kind === 'dual' ? 'text-sky-500' : kind === 'jump' || kind === 'rapid' ? 'text-rose-500' : 'text-muted-foreground/50')} />
                                                                <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                                                                    <div className="flex max-w-full items-center gap-1">
                                                                        <code className="truncate font-mono text-[11px] text-foreground">{detail.to_ip}</code>
                                                                        {isCloudflareIp(detail.to_ip) && <CfTag />}
                                                                        <IpVersionTag version={detail.to_version} />
                                                                    </div>
                                                                    {detail.to_city && <span className="max-w-full truncate text-[10px] text-muted-foreground">{detail.to_city}</span>}
                                                                </div>
                                                            </div>
                                                            <div className="w-[84px] shrink-0 text-right">
                                                                <span className={cn(
                                                                    'inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[10px] font-medium tabular-nums',
                                                                    kind === 'dual' && 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
                                                                    (kind === 'jump' || kind === 'rapid') && 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
                                                                    kind === 'same' && 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                                                    kind === 'normal' && 'border-border bg-muted/50 text-muted-foreground'
                                                                )}>
                                                                    {kind === 'dual' ? '⇄ 双栈'
                                                                        : kind === 'jump' ? <><AlertTriangle className="h-2.5 w-2.5" />跨城 {formatSeconds(detail.interval)}</>
                                                                            : kind === 'same' ? `同城 ${formatSeconds(detail.interval)}`
                                                                                : kind === 'rapid' ? <><Zap className="h-2.5 w-2.5" />{formatSeconds(detail.interval)}</>
                                                                                    : <><Clock className="h-2.5 w-2.5" />{formatSeconds(detail.interval)}</>}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        )}
                                    </Section>
                                )}

                                {/* 签到行为分析 */}
                                {analysis.risk.checkin_analysis && analysis.risk.checkin_analysis.checkin_count > 0 && (
                                    <Section
                                        icon={CalendarCheck}
                                        title="签到行为"
                                        badges={riskFlags.includes('CHECKIN_ANOMALY') && <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">异常</Badge>}
                                    >
                                        <div className="grid grid-cols-3 gap-2">
                                            <MiniStat label="签到次数" value={analysis.risk.checkin_analysis.checkin_count} />
                                            <MiniStat label="签到获得额度" value={`$${(analysis.risk.checkin_analysis.total_quota_awarded / 500000).toFixed(2)}`} />
                                            <MiniStat
                                                label="请求 / 签到"
                                                value={analysis.risk.checkin_analysis.requests_per_checkin.toFixed(1)}
                                                tone={riskFlags.includes('CHECKIN_ANOMALY') ? 'danger' : 'default'}
                                            />
                                        </div>
                                    </Section>
                                )}

                                {/* 登录会话与设备追踪 (NewAPI v1.0 user_sessions) */}
                                {analysis.user_sessions?.supported && analysis.user_sessions.items.length > 0 && (
                                    <Section
                                        icon={MonitorSmartphone}
                                        title={`登录会话与设备 (${analysis.user_sessions.items.length})`}
                                        badges={
                                            <span className="text-[11px] font-normal text-muted-foreground">
                                                {analysis.user_sessions.active_count} 活跃 · {analysis.user_sessions.unique_ips} IP
                                            </span>
                                        }
                                    >
                                        <div className="divide-y divide-border/60 overflow-hidden rounded-lg border border-border/70">
                                            {analysis.user_sessions.items.slice(0, 8).map((sess, sIdx) => (
                                                <div key={`${sess.sid_short}-${sIdx}`} className="flex items-center gap-3 px-3 py-2 text-xs hover:bg-muted/40">
                                                    <MonitorSmartphone className="h-4 w-4 shrink-0 text-muted-foreground" />
                                                    <div className="min-w-0 flex-1" title={sess.user_agent || ''}>
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="truncate font-medium">{sess.device_summary}</span>
                                                            <span className="font-mono text-[10px] text-muted-foreground">#{sess.sid_short}</span>
                                                            {sess.login_method && <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">{sess.login_method}</span>}
                                                        </div>
                                                        <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                                                            {sess.ip || '-'}{sess.geo_label && <span className="font-sans"> · {sess.geo_label}</span>}
                                                        </div>
                                                    </div>
                                                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                                                        {sess.status === 'active' ? (
                                                            <Badge variant="success" className="px-1.5 py-0 text-[10px]">活跃</Badge>
                                                        ) : sess.status === 'revoked' ? (
                                                            <Badge variant="destructive" className="px-1.5 py-0 text-[10px]" title={sess.revoked_reason || ''}>吊销</Badge>
                                                        ) : (
                                                            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">过期</Badge>
                                                        )}
                                                        <span className="text-[10px] tabular-nums text-muted-foreground">{formatTime(sess.last_active_at || sess.created_at)}</span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </Section>
                                )}

                                {/* 最近轨迹 */}
                                {showRecentLogs && analysis.recent_logs && analysis.recent_logs.length > 0 && (
                                    <Section icon={History} title="最近轨迹" badges={<span className="text-[11px] font-normal text-muted-foreground">最新 {Math.min(10, analysis.recent_logs.length)} 条</span>}>
                                        <div className="overflow-hidden rounded-lg border border-border/70">
                                            <table className="w-full text-xs">
                                                <thead>
                                                    <tr className="bg-muted/50 text-[11px] text-muted-foreground">
                                                        <th className="px-3 py-2 text-left font-medium">时间</th>
                                                        <th className="px-2 py-2 text-left font-medium">模型</th>
                                                        <th className="px-2 py-2 text-right font-medium">Tokens</th>
                                                        <th className="px-2 py-2 text-right font-medium">耗时</th>
                                                        <th className="px-3 py-2 text-right font-medium">IP</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-border/60">
                                                    {analysis.recent_logs.slice(0, 10).map((l) => {
                                                        const failed = l.type === 5
                                                        return (
                                                            <tr key={l.id} className="hover:bg-muted/40">
                                                                <td className="whitespace-nowrap px-3 py-2">
                                                                    <span className="flex items-center gap-1.5 tabular-nums text-muted-foreground">
                                                                        <span
                                                                            className={cn('h-1.5 w-1.5 shrink-0 rounded-full', failed ? 'bg-rose-500' : 'bg-emerald-500')}
                                                                            title={failed ? '失败' : '成功'}
                                                                        />
                                                                        {formatTime(l.created_at)}
                                                                    </span>
                                                                </td>
                                                                <td className="max-w-[200px] px-2 py-2" title={l.upstream_request_id ? `${l.model_name} · UpstreamReq: ${l.upstream_request_id}` : l.model_name}>
                                                                    <div className="flex items-center gap-2 min-w-0">
                                                                        <ModelIcon model={l.model_name} className="h-5 w-5" />
                                                                        <div className="min-w-0 flex-1">
                                                                            <div className="flex items-center gap-1.5">
                                                                                <span className="truncate font-medium">{l.model_name || '-'}</span>
                                                                                {failed && <span className="shrink-0 rounded bg-rose-500/10 px-1 text-[10px] text-rose-600 dark:text-rose-400">失败</span>}
                                                                            </div>
                                                                            {(l.token_name || l.channel_name) && (
                                                                                <div className="truncate text-[10px] text-muted-foreground">
                                                                                    {[l.token_name && `令牌 ${l.token_name}`, l.channel_name].filter(Boolean).join(' · ')}
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </td>
                                                                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-muted-foreground" title={`输入 ${l.prompt_tokens} / 输出 ${l.completion_tokens}`}>
                                                                    {formatCompact(l.prompt_tokens)}<span className="text-muted-foreground/50"> / </span>{formatCompact(l.completion_tokens)}
                                                                </td>
                                                                <td className={cn('whitespace-nowrap px-2 py-2 text-right tabular-nums', l.use_time >= 60 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground')}>
                                                                    {formatSeconds(l.use_time)}
                                                                </td>
                                                                <td className="whitespace-nowrap px-3 py-2 text-right">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => l.ip && handleCopy(l.ip, 'IP')}
                                                                        className="font-mono text-muted-foreground hover:text-foreground"
                                                                        title={l.ip ? '点击复制 IP' : undefined}
                                                                    >
                                                                        {l.ip || '-'}
                                                                    </button>
                                                                </td>
                                                            </tr>
                                                        )
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </Section>
                                )}

                                {/* Extra content (e.g. invited users in UserManagement) */}
                                {renderExtra?.(analysis)}
                            </div>
                        ) : (
                            <div className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
                                暂无分析数据
                                <Button variant="outline" size="sm" onClick={() => fetchUserAnalysis()} className="h-8 gap-1.5 text-xs">
                                    <RefreshCw className="h-3.5 w-3.5" />重新加载
                                </Button>
                            </div>
                        )}
                    </div>

                    {/* ── Footer: Actions ── */}
                    <div className="flex-shrink-0 border-t border-border bg-card px-5 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-[11px] text-muted-foreground">
                                {analysis?.user.in_whitelist
                                    ? '该用户在白名单中，自动风控不会处置'
                                    : isBanned ? '该用户当前处于禁用状态' : '处置操作会记录到操作审计'}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} disabled={mutating}>关闭</Button>
                                {analysis?.user.in_whitelist ? (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => { if (!analysis) return; removeFromWhitelist(analysis.user.id) }}
                                        disabled={mutating || analysisLoading}
                                    >
                                        <ShieldX className="mr-1.5 h-3.5 w-3.5" />
                                        移出白名单
                                    </Button>
                                ) : (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => { if (!analysis) return; addToWhitelist(analysis.user.id) }}
                                        disabled={mutating || analysisLoading || !analysis}
                                    >
                                        <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                                        加白名单
                                    </Button>
                                )}
                                {isBanned ? (
                                    <Button
                                        size="sm"
                                        onClick={() => {
                                            if (!analysis) return
                                            setBanConfirmDialog({
                                                open: true, type: 'unban', userId: analysis.user.id,
                                                username: analysis.user.username, displayName: analysis.user.display_name || undefined,
                                                reason: '', disableTokens: false, enableTokens: true,
                                            })
                                        }}
                                        disabled={mutating || analysisLoading}
                                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                                    >
                                        <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                                        解除封禁
                                    </Button>
                                ) : (
                                    <Button
                                        variant="destructive"
                                        size="sm"
                                        onClick={() => {
                                            if (!analysis) return
                                            setBanConfirmDialog({
                                                open: true, type: 'ban', userId: analysis.user.id,
                                                username: analysis.user.username, displayName: analysis.user.display_name || undefined,
                                                reason: '', disableTokens: true, enableTokens: false,
                                            })
                                        }}
                                        disabled={mutating || analysisLoading || !analysis}
                                    >
                                        <ShieldBan className="mr-1.5 h-3.5 w-3.5" />
                                        立即封禁
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                </SheetContent>
            </Sheet>

            {/* ── Ban Confirm Dialog ── */}
            <Dialog open={banConfirmDialog.open} onOpenChange={(o) => setBanConfirmDialog(prev => ({ ...prev, open: o }))}>
                <DialogContent className="max-w-[600px] w-full rounded-xl gap-6 p-6 overflow-visible">
                    <DialogHeader className="space-y-2">
                        <DialogTitle className="flex items-center gap-2 text-lg">
                            {banConfirmDialog.type === 'ban' ? (
                                <><ShieldBan className="h-5 w-5 text-destructive" />确认封禁用户</>
                            ) : (
                                <><ShieldCheck className="h-5 w-5 text-green-600" />确认解封用户</>
                            )}
                        </DialogTitle>
                        <DialogDescription className="text-sm">
                            {banConfirmDialog.type === 'ban'
                                ? <span className="block break-words">即将封禁用户 <span className="font-medium text-foreground">{banConfirmDialog.displayName || banConfirmDialog.username}</span>{banConfirmDialog.displayName && banConfirmDialog.displayName !== banConfirmDialog.username && <span className="text-muted-foreground"> (@{banConfirmDialog.username})</span>}</span>
                                : <span className="block break-words">即将解封用户 <span className="font-medium text-foreground">{banConfirmDialog.displayName || banConfirmDialog.username}</span>{banConfirmDialog.displayName && banConfirmDialog.displayName !== banConfirmDialog.username && <span className="text-muted-foreground"> (@{banConfirmDialog.username})</span>}</span>}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="flex flex-col gap-4">
                        <div className="space-y-2">
                            <label className="text-sm font-medium leading-none">
                                {banConfirmDialog.type === 'ban' ? '请选择封禁原因' : '请选择解封原因'}
                            </label>
                            <Select
                                value={banConfirmDialog.reason}
                                onChange={(e) => setBanConfirmDialog(prev => ({ ...prev, reason: e.target.value }))}
                                className="w-full"
                            >
                                {(banConfirmDialog.type === 'ban' ? BAN_REASONS : UNBAN_REASONS).map((option) => (
                                    <option key={option.value} value={option.value}>{option.label}</option>
                                ))}
                            </Select>
                        </div>

                        <label className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer select-none bg-muted/30 p-2 rounded-md border border-transparent hover:border-border">
                            <input
                                type="checkbox"
                                checked={banConfirmDialog.type === 'ban' ? banConfirmDialog.disableTokens : banConfirmDialog.enableTokens}
                                onChange={(e) => banConfirmDialog.type === 'ban'
                                    ? setBanConfirmDialog(prev => ({ ...prev, disableTokens: e.target.checked }))
                                    : setBanConfirmDialog(prev => ({ ...prev, enableTokens: e.target.checked }))
                                }
                                className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
                            />
                            {banConfirmDialog.type === 'ban' ? '同时禁用该用户所有令牌' : '同时启用该用户所有令牌'}
                        </label>
                    </div>

                    <DialogFooter className="gap-2 sm:gap-0 mt-2">
                        <Button
                            variant="ghost"
                            onClick={() => setBanConfirmDialog(prev => ({ ...prev, open: false }))}
                            disabled={mutating}
                            className="flex-1 sm:flex-none"
                        >
                            取消
                        </Button>
                        {banConfirmDialog.type === 'ban' ? (
                            <Button
                                variant="destructive"
                                disabled={mutating}
                                className="flex-1 sm:flex-none min-w-[100px]"
                                onClick={handleBanConfirm}
                            >
                                {mutating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ShieldBan className="h-4 w-4 mr-2" />}
                                确认封禁
                            </Button>
                        ) : (
                            <Button
                                className="bg-green-600 hover:bg-green-700 flex-1 sm:flex-none min-w-[100px]"
                                disabled={mutating}
                                onClick={handleBanConfirm}
                            >
                                {mutating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ShieldCheck className="h-4 w-4 mr-2" />}
                                确认解封
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    )
}
