import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from './Toast'
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  Search,
  Trash2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  RefreshCw,
  Eye,
  ShieldCheck,
  Github,
  MessageCircle,
  Send,
  Key,
  Shield,
  X,
} from 'lucide-react'
import { Card, CardContent } from './ui/card'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { StatCard } from './StatCard'
import { PageHeader, FilterToolbar, EmptyState, PaginationBar } from './ui/page-shell'
import { TableSkeleton } from './ui/skeleton'
import { cn } from '../lib/utils'
import { UserAnalysisDialog } from './UserAnalysisDialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { AffiliateStats } from './AffiliateStats'
import { PanelWhitelist } from './PanelWhitelist'

interface ActivityStats {
  total_users: number
  active_users: number
  inactive_users: number
  very_inactive_users: number
  never_requested: number
}

interface GroupInfo {
  group_name: string
  user_count: number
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

const SOFT_DELETE_CONFIRM_TEXT = '注销用户'
const HARD_DELETE_CONFIRM_TEXT = '彻底删除'

interface UserInfo {
  id: number
  username: string
  display_name: string | null
  email: string | null
  role: number
  status: number
  quota: number
  used_quota: number
  request_count: number
  group: string | null
  last_request_time: number | null
  activity_level: string
  linux_do_id: string | null
  source?: string
}

export function UserManagement() {
  const { token } = useAuth()
  const { showToast } = useToast()

  const [activeTab, setActiveTab] = useState<'list' | 'affiliate' | 'panel-whitelist'>('list')
  const [stats, setStats] = useState<ActivityStats | null>(null)
  const [users, setUsers] = useState<UserInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [pageSize] = useState(20)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [search, setSearch] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [activityFilter, setActivityFilter] = useState<string>('all')
  const [deleting, setDeleting] = useState(false)
  const [deletingVeryInactive, setDeletingVeryInactive] = useState(false)
  const [deletingNever, setDeletingNever] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // 软删除用户清理
  const [softDeletedCount, setSoftDeletedCount] = useState(0)
  const [purgingSoftDeleted, setPurgingSoftDeleted] = useState(false)

  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean
    title: string
    message: string
    type: 'warning' | 'danger'
    onConfirm: () => void
    details?: { count: number; users: string[] }
    loading?: boolean
    activityLevel?: string
    hardDelete?: boolean
    requireConfirmText?: boolean
    confirmText?: string
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'warning',
    onConfirm: () => {},
  })

  // 删除类高风险操作的二次确认输入
  const [deleteConfirmText, setDeleteConfirmText] = useState('')

  // 用户分析抽屉状态
  const [analysisDialogOpen, setAnalysisDialogOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState<{ id: number; username: string } | null>(null)

  // 邀请用户列表状态
  const [invitedUsers, setInvitedUsers] = useState<{
    inviter: {
      user_id: number
      username: string
      display_name: string
      aff_code: string
      aff_count: number
      aff_quota: number
      aff_history: number
    } | null
    items: Array<{
      user_id: number
      username: string
      display_name: string
      email: string
      status: number
      quota: number
      used_quota: number
      request_count: number
      group: string
      role: number
    }>
    total: number
    stats: {
      total_invited: number
      active_count: number
      banned_count: number
      total_used_quota: number
      total_requests: number
    }
  } | null>(null)
  const [invitedLoading, setInvitedLoading] = useState(false)
  const [invitedPage, setInvitedPage] = useState(1)

  // 批量分组管理状态
  const [groups, setGroups] = useState<GroupInfo[]>([])
  const [groupFilter, setGroupFilter] = useState('')
  const [sourceFilter, setSourceFilter] = useState('')
  const [selectedUserIds, setSelectedUserIds] = useState<Set<number>>(new Set())
  const [batchTargetGroup, setBatchTargetGroup] = useState('')
  const [batchMoving, setBatchMoving] = useState(false)

  // Linux.do 用户名查询状态
  const [linuxDoLookupLoading, setLinuxDoLookupLoading] = useState<string | null>(null)

  const allSelectedOnPage = users.length > 0 && users.every((u) => selectedUserIds.has(u.id))

  const toggleSelectAllOnPage = () => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev)
      const allSelected = users.length > 0 && users.every((u) => next.has(u.id))
      if (allSelected) {
        users.forEach((u) => next.delete(u.id))
      } else {
        users.forEach((u) => next.add(u.id))
      }
      return next
    })
  }

  const toggleSelectUser = (userId: number) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }

  const apiUrl = import.meta.env.VITE_API_URL || ''

  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const fetchStats = useCallback(
    async (quick = false) => {
      try {
        const params = quick ? '?quick=true' : ''
        const response = await fetch(`${apiUrl}/api/users/stats${params}`, {
          headers: getAuthHeaders(),
        })
        const data = await response.json()
        if (data.success) {
          setStats(data.data)
          if (
            quick &&
            data.data.active_users === 0 &&
            data.data.inactive_users === 0 &&
            data.data.very_inactive_users === 0
          ) {
            setTimeout(() => fetchStats(false), 100)
          }
        }
      } catch (error) {
        console.error('Failed to fetch stats:', error)
      }
    },
    [apiUrl, getAuthHeaders]
  )

  const fetchSoftDeletedCount = useCallback(async () => {
    try {
      const response = await fetch(`${apiUrl}/api/users/soft-deleted/count`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setSoftDeletedCount(data.data?.count || 0)
      }
    } catch (error) {
      console.error('Failed to fetch soft deleted count:', error)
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

  const batchMoveUsers = async () => {
    if (selectedUserIds.size === 0) {
      showToast('error', '请选择用户')
      return
    }
    if (!batchTargetGroup) {
      showToast('error', '请选择目标分组')
      return
    }
    setBatchMoving(true)
    try {
      const response = await fetch(`${apiUrl}/api/auto-group/batch-move`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          user_ids: Array.from(selectedUserIds),
          target_group: batchTargetGroup,
        }),
      })
      const data = await response.json()
      if (data.success || data.data?.success_count > 0) {
        showToast('success', data.data?.message || `成功移动 ${data.data?.success_count || 0} 个用户`)
        setSelectedUserIds(new Set())
        setBatchTargetGroup('')
        fetchUsers()
      } else {
        showToast('error', data.message || '移动失败')
      }
    } catch (error) {
      console.error('Failed to batch move users:', error)
      showToast('error', '网络错误')
    } finally {
      setBatchMoving(false)
    }
  }

  const previewPurgeSoftDeleted = async () => {
    setDeleteConfirmText('')
    setConfirmDialog({
      isOpen: true,
      title: '清理已软删除用户',
      message: '正在查询已软删除的用户...',
      type: 'danger',
      loading: true,
      hardDelete: true,
      requireConfirmText: true,
      confirmText: HARD_DELETE_CONFIRM_TEXT,
      onConfirm: () => executePurgeSoftDeleted(),
    })

    try {
      const response = await fetch(`${apiUrl}/api/users/soft-deleted/purge`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ dry_run: true }),
      })
      const data = await response.json()
      if (data.success && data.data) {
        const count = data.data.count ?? data.data.affected_count ?? data.data.affected ?? 0
        const usernames = Array.isArray(data.data.users) ? data.data.users : []
        if (count === 0) {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
          showToast('info', '没有需要清理的软删除用户')
          return
        }
        setConfirmDialog((prev) => ({
          ...prev,
          message: `确定要彻底清理 ${count} 个已软删除的用户吗？\n\n此操作将永久移除这些已注销用户及所有关联数据，不可恢复。`,
          details: { count, users: usernames },
          loading: false,
        }))
      } else {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
        showToast('error', data.message || '预览失败')
      }
    } catch (error) {
      console.error('Failed to preview purge:', error)
      setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
      showToast('error', '预览失败')
    }
  }

  const executePurgeSoftDeleted = async () => {
    setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
    setPurgingSoftDeleted(true)
    try {
      const response = await fetch(`${apiUrl}/api/users/soft-deleted/purge`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ dry_run: false, confirm_text: HARD_DELETE_CONFIRM_TEXT }),
      })
      const data = await response.json()
      if (data.success) {
        showToast('success', data.message)
        setSoftDeletedCount(0)
        fetchStats()
      } else {
        showToast('error', data.message || '清理失败')
      }
    } catch (error) {
      console.error('Failed to purge soft deleted:', error)
      showToast('error', '清理失败')
    } finally {
      setPurgingSoftDeleted(false)
    }
  }

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        page_size: pageSize.toString(),
      })
      if (search) params.append('search', search)
      if (activityFilter && activityFilter !== 'all') params.append('activity', activityFilter)
      if (groupFilter) params.append('group', groupFilter)
      if (sourceFilter) params.append('source', sourceFilter)

      const response = await fetch(`${apiUrl}/api/users?${params}`, {
        headers: getAuthHeaders(),
      })
      const data = await response.json()
      if (data.success) {
        setUsers(data.data.items)
        setTotal(data.data.total)
        setTotalPages(data.data.total_pages)
      }
    } catch (error) {
      console.error('Failed to fetch users:', error)
      showToast('error', '加载用户列表失败')
    } finally {
      setLoading(false)
    }
  }, [apiUrl, getAuthHeaders, page, pageSize, search, activityFilter, groupFilter, sourceFilter, showToast])

  const addToWhitelist = useCallback(
    async (userId: number, username: string) => {
      try {
        const response = await fetch(`${apiUrl}/api/ai-ban/whitelist/add`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify({ user_id: userId }),
        })
        const data = await response.json()
        if (data.success) {
          showToast('success', `已将 ${username} 添加到 AI 封禁白名单`)
        } else {
          showToast('error', data.message || '添加失败')
        }
      } catch (error) {
        console.error('Failed to add to whitelist:', error)
        showToast('error', '添加到白名单失败')
      }
    },
    [apiUrl, getAuthHeaders, showToast]
  )

  const [deleteUserTarget, setDeleteUserTarget] = useState<{
    userId: number
    username: string
    activityLevel: string
  } | null>(null)
  const [deleteMode, setDeleteMode] = useState<'soft' | 'hard'>('soft')

  const deleteUser = async (userId: number, username: string) => {
    const userToDelete = users.find((u) => u.id === userId)
    setDeleteUserTarget({
      userId,
      username,
      activityLevel: userToDelete?.activity_level || '',
    })
    setDeleteMode('soft')
    setDeleteConfirmText('')
    setConfirmDialog({
      isOpen: true,
      title: '删除用户',
      message: '请选择删除方式：',
      type: 'danger',
      onConfirm: () => {},
    })
  }

  const executeDeleteUser = async () => {
    if (!deleteUserTarget) return

    const { userId, activityLevel } = deleteUserTarget
    const hardDelete = deleteMode === 'hard'

    setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
    setDeleting(true)
    try {
      const response = await fetch(`${apiUrl}/api/users/${userId}?hard_delete=${hardDelete}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          confirm_text: deleteConfirmText,
        }),
      })
      const data = await response.json()
      if (data.success) {
        showToast('success', data.message)
        setUsers((prev) => prev.filter((u) => u.id !== userId))
        setTotal((prev) => prev - 1)
        if (stats) {
          setStats((prev) =>
            prev
              ? {
                  ...prev,
                  total_users: prev.total_users - 1,
                  active_users: activityLevel === 'active' ? prev.active_users - 1 : prev.active_users,
                  inactive_users: activityLevel === 'inactive' ? prev.inactive_users - 1 : prev.inactive_users,
                  very_inactive_users:
                    activityLevel === 'very_inactive' ? prev.very_inactive_users - 1 : prev.very_inactive_users,
                  never_requested: activityLevel === 'never' ? prev.never_requested - 1 : prev.never_requested,
                }
              : null
          )
        }
        if (!hardDelete) {
          fetchSoftDeletedCount()
        }
      } else {
        showToast('error', data.message || '删除失败')
      }
    } catch (error) {
      console.error('Failed to delete user:', error)
      showToast('error', '删除用户失败')
    } finally {
      setDeleting(false)
      setDeleteUserTarget(null)
    }
  }

  const previewBatchDelete = async (level: string, hardDelete: boolean = false) => {
    setDeleteConfirmText('')

    const levelLabel =
      level === 'never' ? '从未请求' : level === 'inactive' ? '不活跃' : '非常不活跃'
    const actionLabel = hardDelete ? '彻底删除' : '注销'
    const confirmText = hardDelete ? HARD_DELETE_CONFIRM_TEXT : SOFT_DELETE_CONFIRM_TEXT

    setConfirmDialog({
      isOpen: true,
      title: `批量${actionLabel}用户`,
      message: `正在查询${levelLabel}的用户...`,
      type: 'danger',
      loading: true,
      activityLevel: level,
      hardDelete,
      requireConfirmText: true,
      confirmText,
      onConfirm: () => executeBatchDelete(level, hardDelete),
    })

    try {
      const response = await fetch(`${apiUrl}/api/users/batch-delete`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ activity_level: level, dry_run: true, hard_delete: hardDelete }),
      })
      const data = await response.json()
      if (data.success && data.data) {
        const count = data.data.count ?? data.data.affected_count ?? data.data.affected ?? 0
        const usernames = Array.isArray(data.data.users) ? data.data.users : []
        if (count === 0) {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
          showToast('info', '没有符合条件的用户')
          return
        }
        const warningText = hardDelete
          ? '彻底删除将永久移除用户及所有关联数据（令牌、配额、任务等），此操作不可恢复。'
          : '此操作为注销（软删除），数据可通过数据库恢复。'
        setConfirmDialog((prev) => ({
          ...prev,
          message: `确定要${actionLabel} ${count} 个${levelLabel}的用户吗？\n\n${warningText}`,
          details: { count, users: usernames },
          loading: false,
        }))
      } else {
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
        showToast('error', data.message || '预览失败')
      }
    } catch (error) {
      console.error('Failed to preview batch delete:', error)
      setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
      showToast('error', '预览失败')
    }
  }

  const executeBatchDelete = async (level: string, hardDelete: boolean = false) => {
    setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
    const setBatchLoading = level === 'very_inactive' ? setDeletingVeryInactive : setDeletingNever
    setBatchLoading(true)
    try {
      const response = await fetch(`${apiUrl}/api/users/batch-delete`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          activity_level: level,
          dry_run: false,
          hard_delete: hardDelete,
          confirm_text: hardDelete ? HARD_DELETE_CONFIRM_TEXT : SOFT_DELETE_CONFIRM_TEXT,
        }),
      })
      const data = await response.json()
      if (data.success) {
        showToast('success', data.message)
        setPage(1)
        Promise.all([fetchUsers(), fetchStats()])
        if (!hardDelete) {
          fetchSoftDeletedCount()
        }
      } else {
        showToast('error', data.message || '批量删除失败')
      }
    } catch (error) {
      console.error('Failed to batch delete:', error)
      showToast('error', '批量删除失败')
    } finally {
      setBatchLoading(false)
    }
  }

  const handleSearch = () => {
    setPage(1)
    setSearch(searchInput.trim())
  }

  const resetFilters = () => {
    setSearchInput('')
    setSearch('')
    setActivityFilter('all')
    setGroupFilter('')
    setSourceFilter('')
    setPage(1)
  }

  useEffect(() => {
    fetchStats(true)
    fetchSoftDeletedCount()
    fetchGroups()
  }, [fetchStats, fetchSoftDeletedCount, fetchGroups])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([fetchUsers(), fetchStats(), fetchSoftDeletedCount()])
    setRefreshing(false)
    showToast('success', '数据已刷新')
  }

  const openUserAnalysis = (userId: number, username: string) => {
    setSelectedUser({ id: userId, username })
    setAnalysisDialogOpen(true)
    setInvitedUsers(null)
    setInvitedPage(1)
  }

  const fetchInvitedUsers = useCallback(async () => {
    if (!selectedUser || !analysisDialogOpen) return
    setInvitedLoading(true)
    try {
      const response = await fetch(
        `${apiUrl}/api/users/${selectedUser.id}/invited?page=${invitedPage}&page_size=10`,
        { headers: getAuthHeaders() }
      )
      const res = await response.json()
      if (res.success) {
        setInvitedUsers(res.data)
      }
    } catch (e) {
      console.error('Failed to fetch invited users:', e)
    } finally {
      setInvitedLoading(false)
    }
  }, [apiUrl, getAuthHeaders, selectedUser, analysisDialogOpen, invitedPage])

  useEffect(() => {
    if (analysisDialogOpen && selectedUser) {
      fetchInvitedUsers()
    }
  }, [analysisDialogOpen, selectedUser, invitedPage, fetchInvitedUsers])

  const formatQuota = (quota: number) => `$${(quota / 500000).toFixed(2)}`

  const formatLastRequest = (user: UserInfo) => {
    if (user.last_request_time) {
      return new Date(user.last_request_time * 1000).toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    }
    if (user.request_count > 0) {
      return <span className="text-muted-foreground">有请求记录</span>
    }
    return <span className="text-muted-foreground">从未</span>
  }

  const getActivityBadge = (level: string) => {
    const baseClass = 'justify-center text-[11px]'
    switch (level) {
      case 'active':
        return (
          <Badge variant="success" className={baseClass}>
            活跃
          </Badge>
        )
      case 'inactive':
        return (
          <Badge variant="warning" className={baseClass}>
            不活跃
          </Badge>
        )
      case 'very_inactive':
        return (
          <Badge variant="destructive" className={baseClass}>
            非常不活跃
          </Badge>
        )
      case 'never':
        return (
          <Badge variant="secondary" className={baseClass}>
            从未请求
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className={baseClass}>
            {level}
          </Badge>
        )
    }
  }

  const getRoleBadge = (role: number) => {
    switch (role) {
      case 1:
        return (
          <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
            普通用户
          </Badge>
        )
      case 10:
        return (
          <Badge variant="secondary" className="text-[11px]">
            管理员
          </Badge>
        )
      case 100:
        return (
          <Badge variant="warning" className="text-[11px] gap-1">
            <ShieldCheck className="w-3 h-3 shrink-0" />
            超级管理员
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="text-[11px] tabular-nums">
            角色 {role}
          </Badge>
        )
    }
  }

  const getStatusBadge = (status: number) => {
    switch (status) {
      case 1:
        return (
          <Badge variant="success" className="text-[11px]">
            正常
          </Badge>
        )
      case 2:
        return (
          <Badge variant="destructive" className="text-[11px]">
            禁用
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="text-[11px]">
            未知
          </Badge>
        )
    }
  }

  const currentDialogConfirmText = deleteUserTarget
    ? deleteMode === 'hard'
      ? HARD_DELETE_CONFIRM_TEXT
      : SOFT_DELETE_CONFIRM_TEXT
    : confirmDialog.requireConfirmText
    ? confirmDialog.confirmText
    : ''
  const confirmActionDisabled = Boolean(
    confirmDialog.loading || (currentDialogConfirmText && deleteConfirmText !== currentDialogConfirmText)
  )

  const isHardConfirm =
    confirmDialog.hardDelete || (deleteUserTarget !== null && deleteMode === 'hard')
  const hasActiveFilters = Boolean(
    search || activityFilter !== 'all' || groupFilter || sourceFilter
  )

  const statsCalculating =
    stats?.active_users === 0 &&
    stats?.inactive_users === 0 &&
    stats?.very_inactive_users === 0 &&
    (stats?.never_requested || 0) > 0

  return (
    <div className="space-y-5">
      <PageHeader
        title="用户管理"
        description="检索与治理全站注册账户、僵尸号清理、邀请返利核算及面板统计白名单"
        actions={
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
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'list' | 'affiliate' | 'panel-whitelist')}
        className="w-full"
      >
        <TabsList className="w-fit">
          <TabsTrigger value="list" className="gap-1.5">
            <Users className="h-3.5 w-3.5" />
            用户列表
          </TabsTrigger>
          <TabsTrigger value="affiliate" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            邀请返利统计
          </TabsTrigger>
          <TabsTrigger value="panel-whitelist" className="gap-1.5">
            <Shield className="h-3.5 w-3.5" />
            面板白名单
          </TabsTrigger>
        </TabsList>

        {/* forceMount + data-state hide：保留列表 tab 的状态/筛选/分页 */}
        <TabsContent
          value="list"
          forceMount
          className="data-[state=inactive]:hidden mt-5 space-y-5"
        >
          {/* Activity Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              title="活跃用户"
              value={stats?.active_users || 0}
              subValue={statsCalculating ? '计算中...' : '7 天内有请求'}
              icon={UserCheck}
              color="emerald"
              onClick={() => {
                setActivityFilter(activityFilter === 'active' ? 'all' : 'active')
                setPage(1)
              }}
              className={cn(
                activityFilter === 'active' &&
                  'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
              )}
            />
            <StatCard
              title="不活跃用户"
              value={stats?.inactive_users || 0}
              subValue={statsCalculating ? '计算中...' : '7–30 天内有请求'}
              icon={Clock}
              color="amber"
              onClick={() => {
                setActivityFilter(activityFilter === 'inactive' ? 'all' : 'inactive')
                setPage(1)
              }}
              className={cn(
                activityFilter === 'inactive' &&
                  'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
              )}
            />
            <StatCard
              title="非常不活跃"
              value={stats?.very_inactive_users || 0}
              subValue={statsCalculating ? '计算中...' : '超过 30 天无请求'}
              icon={UserX}
              color="red"
              onClick={() => {
                setActivityFilter(activityFilter === 'very_inactive' ? 'all' : 'very_inactive')
                setPage(1)
              }}
              className={cn(
                activityFilter === 'very_inactive' &&
                  'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
              )}
            />
            <StatCard
              title="从未请求"
              value={stats?.never_requested || 0}
              subValue="注册后未使用"
              icon={Users}
              color="gray"
              onClick={() => {
                setActivityFilter(activityFilter === 'never' ? 'all' : 'never')
                setPage(1)
              }}
              className={cn(
                activityFilter === 'never' &&
                  'border-foreground/50 bg-accent/25 ring-1 ring-foreground/15'
              )}
            />
          </div>

          {/* Batch Lifecycle Governance Panel */}
          <Card className="overflow-hidden">
            <CardContent className="p-0 divide-y divide-border">
              {/* 批量注销 */}
              <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-md border border-amber-500/20 bg-amber-500/10 flex items-center justify-center shrink-0">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">批量注销不活跃用户</div>
                    <p className="text-[11px] text-muted-foreground">
                      软删除保留数据可恢复，不影响既有数据库参照完整性
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs tabular-nums"
                    onClick={() => previewBatchDelete('very_inactive', false)}
                    disabled={deletingVeryInactive || !stats?.very_inactive_users}
                  >
                    {deletingVeryInactive ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 mr-1.5 text-amber-600 dark:text-amber-400" />
                    )}
                    注销非常不活跃 ({(stats?.very_inactive_users || 0).toLocaleString('zh-CN')})
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs tabular-nums"
                    onClick={() => previewBatchDelete('never', false)}
                    disabled={deletingNever || !stats?.never_requested}
                  >
                    {deletingNever ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                    )}
                    注销从未请求 ({(stats?.never_requested || 0).toLocaleString('zh-CN')})
                  </Button>
                </div>
              </div>

              {/* 彻底删除 */}
              <div className="px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 bg-muted/15">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-7 w-7 rounded-md border border-red-500/20 bg-red-500/10 flex items-center justify-center shrink-0">
                    <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      彻底删除（不可逆高危操作）
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      永久移除账户及关联令牌、配额、异步任务等全部记录
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs border-red-500/25 text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400"
                    onClick={() => previewBatchDelete('very_inactive', true)}
                    disabled={deletingVeryInactive || !stats?.very_inactive_users}
                  >
                    {deletingVeryInactive ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    彻底删除非常不活跃
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs border-red-500/25 text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400"
                    onClick={() => previewBatchDelete('never', true)}
                    disabled={deletingNever || !stats?.never_requested}
                  >
                    {deletingNever ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    彻底删除从未请求
                  </Button>
                  {softDeletedCount > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs tabular-nums border-red-500/25 text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400"
                      onClick={previewPurgeSoftDeleted}
                      disabled={purgingSoftDeleted}
                    >
                      {purgingSoftDeleted ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      彻底清理注销用户 ({softDeletedCount.toLocaleString('zh-CN')})
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Filter Toolbar */}
          <FilterToolbar
            rightSlot={
              <Badge variant="secondary" className="text-[11px] font-normal tabular-nums">
                共 {total.toLocaleString('zh-CN')} 人
              </Badge>
            }
          >
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="搜索用户名 / 邮箱 / LinuxDoID / 邀请码..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSearch()
                }}
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Button size="sm" onClick={handleSearch} className="h-8 text-xs">
              搜索
            </Button>

            <Select
              value={activityFilter}
              onChange={(e) => {
                setActivityFilter(e.target.value)
                setPage(1)
              }}
              className="h-8 w-32 text-xs"
            >
              <option value="all">所有状态</option>
              <option value="active">活跃用户</option>
              <option value="inactive">不活跃用户</option>
              <option value="very_inactive">非常不活跃</option>
              <option value="never">从未请求</option>
            </Select>

            <Select
              value={groupFilter}
              onChange={(e) => {
                setGroupFilter(e.target.value)
                setPage(1)
              }}
              className="h-8 w-32 text-xs"
            >
              <option value="">所有分组</option>
              {groups.map((g) => (
                <option key={g.group_name} value={g.group_name}>
                  {g.group_name}
                </option>
              ))}
            </Select>

            <Select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value)
                setPage(1)
              }}
              className="h-8 w-32 text-xs"
            >
              <option value="">所有来源</option>
              {Object.entries(SOURCE_LABELS).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
            </Select>

            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
              >
                <X className="h-3.5 w-3.5" />
                清除筛选
              </Button>
            )}
          </FilterToolbar>

          {/* Batch Group Move Bar */}
          {users.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3 py-2 rounded-lg border border-border bg-muted/25">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-muted-foreground tabular-nums">
                  已选择 <strong className="font-semibold text-foreground">{selectedUserIds.size}</strong> 个
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={toggleSelectAllOnPage}
                >
                  {allSelectedOnPage ? '取消全选本页' : '全选本页'}
                </Button>
                {selectedUserIds.size > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground"
                    onClick={() => setSelectedUserIds(new Set())}
                  >
                    清空
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <Select
                  value={batchTargetGroup}
                  onChange={(e) => setBatchTargetGroup(e.target.value)}
                  disabled={batchMoving || selectedUserIds.size === 0}
                  className="h-8 w-full sm:w-44 text-xs"
                >
                  <option value="">选择目标分组</option>
                  {groups.map((g) => (
                    <option key={g.group_name} value={g.group_name}>
                      {g.group_name}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  className="h-8 text-xs shrink-0"
                  onClick={batchMoveUsers}
                  disabled={batchMoving || selectedUserIds.size === 0 || !batchTargetGroup}
                >
                  {batchMoving && <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />}
                  批量移动
                </Button>
              </div>
            </div>
          )}

          {/* Users Table */}
          {loading && !users.length ? (
            <TableSkeleton rows={8} columns={8} />
          ) : users.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      role="checkbox"
                      aria-label="全选本页用户"
                      checked={allSelectedOnPage}
                      onChange={toggleSelectAllOnPage}
                      className="h-4 w-4 rounded border-input accent-foreground cursor-pointer"
                    />
                  </TableHead>
                  <TableHead className="w-16">ID</TableHead>
                  <TableHead>用户</TableHead>
                  <TableHead className="hidden sm:table-cell">角色</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="hidden lg:table-cell">Linux.do</TableHead>
                  <TableHead className="text-right">余额 (USD)</TableHead>
                  <TableHead className="text-right hidden sm:table-cell">已用</TableHead>
                  <TableHead className="text-right hidden md:table-cell">请求数</TableHead>
                  <TableHead className="hidden md:table-cell">最后请求</TableHead>
                  <TableHead>活跃度</TableHead>
                  <TableHead className="w-24 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow
                    key={user.id}
                    data-state={selectedUserIds.has(user.id) ? 'selected' : undefined}
                    className="group"
                  >
                    <TableCell className="w-10">
                      <input
                        type="checkbox"
                        role="checkbox"
                        aria-label={`选择用户 ${user.username}`}
                        checked={selectedUserIds.has(user.id)}
                        onChange={() => toggleSelectUser(user.id)}
                        className="h-4 w-4 rounded border-input accent-foreground cursor-pointer"
                      />
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                      #{user.id}
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="group/user flex items-center gap-2.5 text-left"
                        onClick={() => openUserAnalysis(user.id, user.username)}
                        title="在右侧抽屉打开用户风控与消耗画像"
                      >
                        <div className="h-7 w-7 rounded-md border border-border bg-muted/60 flex items-center justify-center text-xs font-semibold text-foreground shrink-0">
                          {user.username[0]?.toUpperCase() || '#'}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-foreground group-hover/user:text-primary group-hover/user:underline underline-offset-4 truncate">
                            {user.username}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            {user.display_name && user.display_name !== user.username && (
                              <span className="text-[11px] text-muted-foreground truncate max-w-[120px]">
                                {user.display_name}
                              </span>
                            )}
                            <span className="inline-flex items-center rounded border border-border bg-muted/40 px-1.5 py-0 text-[10px] font-mono text-muted-foreground">
                              {user.group || 'default'}
                            </span>
                          </div>
                        </div>
                      </button>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{getRoleBadge(user.role)}</TableCell>
                    <TableCell>{getStatusBadge(user.status)}</TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {user.linux_do_id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const lid = user.linux_do_id
                            if (!lid || linuxDoLookupLoading) return
                            setLinuxDoLookupLoading(lid)
                            try {
                              const res = await fetch(
                                `${apiUrl}/api/linuxdo/lookup/${encodeURIComponent(lid)}`,
                                { headers: getAuthHeaders() }
                              )
                              const data = await res.json()
                              if (data.success && data.data?.profile_url) {
                                window.open(data.data.profile_url, '_blank')
                              } else if (data.error_type === 'rate_limit') {
                                showToast(
                                  'error',
                                  data.message || `请求被限速，请等待 ${data.wait_seconds || '?'} 秒后重试`
                                )
                              } else if (data.fallback_url) {
                                window.open(data.fallback_url, '_blank')
                                showToast('info', '服务器查询失败，已在新标签页打开 Linux.do 证书页面')
                              } else {
                                showToast('error', data.message || '查询 Linux.do 用户名失败')
                              }
                            } catch {
                              showToast('error', '查询 Linux.do 用户名失败')
                            } finally {
                              setLinuxDoLookupLoading(null)
                            }
                          }}
                          disabled={linuxDoLookupLoading === user.linux_do_id}
                          className="text-xs font-mono tabular-nums text-foreground/80 hover:text-foreground underline-offset-4 hover:underline disabled:opacity-50 cursor-pointer"
                          title="点击查看 Linux.do 用户主页"
                        >
                          {linuxDoLookupLoading === user.linux_do_id ? '查询中...' : user.linux_do_id}
                        </button>
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs sm:text-sm font-semibold text-foreground tabular-nums">
                      {formatQuota(user.quota)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-xs text-muted-foreground hidden sm:table-cell tabular-nums">
                      {formatQuota(user.used_quota)}
                    </TableCell>
                    <TableCell className="text-right hidden md:table-cell tabular-nums text-xs sm:text-sm font-medium">
                      {user.request_count.toLocaleString('zh-CN')}
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatLastRequest(user)}
                    </TableCell>
                    <TableCell>{getActivityBadge(user.activity_level)}</TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-0.5 sm:opacity-75 sm:group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          onClick={() => openUserAnalysis(user.id, user.username)}
                          title="用户分析画像"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-emerald-600 dark:hover:text-emerald-400"
                          onClick={() => addToWhitelist(user.id, user.username)}
                          title="加入 AI 封禁白名单"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          onClick={() => deleteUser(user.id, user.username)}
                          disabled={deleting}
                          title="删除用户"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              icon={Users}
              title={hasActiveFilters ? '没有找到符合条件的用户' : '暂无用户数据'}
              description={
                hasActiveFilters
                  ? '请尝试调整搜索词或清除状态、分组及注册来源筛选'
                  : '数据库中尚无可见用户记录'
              }
              action={
                hasActiveFilters ? (
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    清除筛选条件
                  </Button>
                ) : undefined
              }
            />
          )}

          {/* Pagination */}
          {users.length > 0 && (
            <PaginationBar
              page={page}
              totalPages={totalPages}
              total={total}
              onPageChange={setPage}
              loading={loading}
            />
          )}

          {/* Confirm Dialog */}
          <Dialog
            open={confirmDialog.isOpen}
            onOpenChange={(open: boolean) => {
              setConfirmDialog((prev) => ({ ...prev, isOpen: open }))
              if (!open) {
                setDeleteConfirmText('')
                setDeleteUserTarget(null)
              }
            }}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle className={isHardConfirm ? 'text-red-600 dark:text-red-400' : ''}>
                  {confirmDialog.title}
                </DialogTitle>
                <DialogDescription className="whitespace-pre-line">
                  {confirmDialog.message}
                </DialogDescription>
              </DialogHeader>
              {confirmDialog.loading ? (
                <div className="py-8 flex flex-col items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground mb-2.5" />
                  <p className="text-xs text-muted-foreground">正在查询用户数据，请等待预览结果...</p>
                </div>
              ) : deleteUserTarget ? (
                <div className="py-2 space-y-4">
                  <div className="text-xs text-muted-foreground">
                    目标账户:{' '}
                    <span className="font-mono font-medium text-foreground">
                      {deleteUserTarget.username}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    <label
                      className={cn(
                        'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors',
                        deleteMode === 'soft'
                          ? 'border-foreground bg-accent/40'
                          : 'border-border hover:border-foreground/30'
                      )}
                    >
                      <input
                        type="radio"
                        name="deleteMode"
                        checked={deleteMode === 'soft'}
                        onChange={() => {
                          setDeleteMode('soft')
                          setDeleteConfirmText('')
                        }}
                        className="mt-0.5 accent-foreground"
                      />
                      <div>
                        <div className="text-sm font-medium">注销用户</div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          数据保留，可通过数据库恢复；用户名仍被占用。
                        </div>
                      </div>
                    </label>
                    <label
                      className={cn(
                        'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors',
                        deleteMode === 'hard'
                          ? 'border-red-500/50 bg-red-500/10'
                          : 'border-border hover:border-red-500/30'
                      )}
                    >
                      <input
                        type="radio"
                        name="deleteMode"
                        checked={deleteMode === 'hard'}
                        onChange={() => {
                          setDeleteMode('hard')
                          setDeleteConfirmText('')
                        }}
                        className="mt-0.5 accent-red-600"
                      />
                      <div>
                        <div className="text-sm font-medium text-red-600 dark:text-red-400">
                          彻底删除
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          永久删除用户及所有关联数据（令牌、配额等），不可恢复。
                        </div>
                      </div>
                    </label>
                  </div>
                  <div className="border-t border-border pt-3.5">
                    <p
                      className={cn(
                        'text-xs font-medium mb-2',
                        deleteMode === 'hard'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      )}
                    >
                      请输入{' '}
                      <span className="font-mono border border-border bg-muted px-1.5 py-0.5 rounded text-foreground">
                        {currentDialogConfirmText}
                      </span>{' '}
                      以确认操作：
                    </p>
                    <Input
                      value={deleteConfirmText}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                      placeholder={`请输入 ${currentDialogConfirmText}`}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>
              ) : (
                confirmDialog.details && (
                  <div className="py-2 space-y-4">
                    <div>
                      <p className="text-xs text-muted-foreground mb-2">
                        将{confirmDialog.hardDelete ? '彻底删除' : '注销'}以下用户（前 20 个预览）：
                      </p>
                      <div className="max-h-36 overflow-y-auto rounded-lg border border-border bg-muted/40 p-2.5 custom-scrollbar">
                        <div className="flex flex-wrap gap-1.5">
                          {confirmDialog.details.users.map((username, i) => (
                            <Badge key={i} variant="outline" className="font-mono text-[11px]">
                              {username}
                            </Badge>
                          ))}
                          {confirmDialog.details.count > 20 && (
                            <Badge variant="secondary" className="tabular-nums text-[11px]">
                              +{confirmDialog.details.count - 20} 更多
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    {confirmDialog.requireConfirmText && (
                      <div className="border-t border-border pt-3.5">
                        <p
                          className={cn(
                            'text-xs font-medium mb-2',
                            confirmDialog.hardDelete
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          )}
                        >
                          请输入{' '}
                          <span className="font-mono border border-border bg-muted px-1.5 py-0.5 rounded text-foreground">
                            {currentDialogConfirmText}
                          </span>{' '}
                          以确认操作：
                        </p>
                        <Input
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          placeholder={`请输入 ${currentDialogConfirmText}`}
                          className="h-9 text-sm"
                        />
                      </div>
                    )}
                  </div>
                )
              )}
              <DialogFooter>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setConfirmDialog((prev) => ({ ...prev, isOpen: false }))
                    setDeleteConfirmText('')
                    setDeleteUserTarget(null)
                  }}
                >
                  取消
                </Button>
                <Button
                  size="sm"
                  variant={
                    confirmDialog.type === 'danger' ||
                    (deleteUserTarget !== null && deleteMode === 'hard')
                      ? 'destructive'
                      : 'default'
                  }
                  onClick={() => {
                    if (deleteUserTarget) {
                      executeDeleteUser()
                    } else {
                      confirmDialog.onConfirm()
                    }
                  }}
                  disabled={confirmActionDisabled}
                >
                  {deleteUserTarget
                    ? deleteMode === 'hard'
                      ? '确认彻底删除'
                      : '确认注销'
                    : confirmDialog.hardDelete
                    ? '确认彻底删除'
                    : '确认注销'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* User Analysis Sheet Drawer */}
          {selectedUser && (
            <UserAnalysisDialog
              open={analysisDialogOpen}
              onOpenChange={setAnalysisDialogOpen}
              userId={selectedUser.id}
              username={selectedUser.username}
              source="user_management"
              onBanned={() => fetchUsers()}
              onUnbanned={() => fetchUsers()}
              onWhitelistChanged={() => fetchUsers()}
              renderExtra={() => (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider">
                      <Users className="w-3.5 h-3.5" />
                      邀请裂变用户
                    </h4>
                    {invitedUsers?.inviter?.aff_code && (
                      <Badge variant="outline" className="text-[11px] px-1.5 py-0 font-mono">
                        邀请码 {invitedUsers.inviter.aff_code}
                      </Badge>
                    )}
                    {invitedUsers?.stats && invitedUsers.stats.total_invited > 0 && (
                      <Badge variant="secondary" className="text-[11px] px-1.5 py-0 tabular-nums">
                        共 {invitedUsers.stats.total_invited} 人
                      </Badge>
                    )}
                  </div>

                  {invitedLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  ) : invitedUsers?.items && invitedUsers.items.length > 0 ? (
                    <>
                      <div className="grid grid-cols-4 gap-2">
                        <div className="rounded-lg border border-border bg-muted/30 p-2 text-center">
                          <div className="text-sm font-semibold tabular-nums">
                            {invitedUsers.stats.total_invited}
                          </div>
                          <div className="text-[11px] text-muted-foreground">邀请总数</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/30 p-2 text-center">
                          <div className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {invitedUsers.stats.active_count}
                          </div>
                          <div className="text-[11px] text-muted-foreground">活跃用户</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/30 p-2 text-center">
                          <div
                            className={cn(
                              'text-sm font-semibold tabular-nums',
                              invitedUsers.stats.banned_count > 0 && 'text-red-600 dark:text-red-400'
                            )}
                          >
                            {invitedUsers.stats.banned_count}
                          </div>
                          <div className="text-[11px] text-muted-foreground">已封禁</div>
                        </div>
                        <div className="rounded-lg border border-border bg-muted/30 p-2 text-center">
                          <div className="text-sm font-semibold tabular-nums">
                            ${(invitedUsers.stats.total_used_quota / 500000).toFixed(2)}
                          </div>
                          <div className="text-[11px] text-muted-foreground">总消耗</div>
                        </div>
                      </div>

                      <Table>
                        <TableHeader>
                          <TableRow className="h-8">
                            <TableHead className="h-8 text-xs w-[64px]">ID</TableHead>
                            <TableHead className="h-8 text-xs">用户名</TableHead>
                            <TableHead className="h-8 text-xs w-[64px]">状态</TableHead>
                            <TableHead className="h-8 text-xs text-right">请求数</TableHead>
                            <TableHead className="h-8 text-xs text-right">消耗</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {invitedUsers.items.map((u) => (
                            <TableRow key={u.user_id} className="h-8">
                              <TableCell className="py-1.5 text-xs text-muted-foreground font-mono tabular-nums">
                                #{u.user_id}
                              </TableCell>
                              <TableCell className="py-1.5 text-xs">
                                <button
                                  type="button"
                                  onClick={() => openUserAnalysis(u.user_id, u.username)}
                                  className="font-medium text-foreground hover:text-primary hover:underline underline-offset-4"
                                >
                                  {u.username}
                                </button>
                                {u.display_name && u.display_name !== u.username && (
                                  <span className="text-muted-foreground ml-1">
                                    ({u.display_name})
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="py-1.5 text-xs">
                                {u.status === 2 ? (
                                  <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                                    禁用
                                  </Badge>
                                ) : (
                                  <Badge variant="success" className="text-[10px] px-1.5 py-0">
                                    正常
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="py-1.5 text-xs text-right tabular-nums">
                                {u.request_count.toLocaleString('zh-CN')}
                              </TableCell>
                              <TableCell className="py-1.5 text-xs text-right tabular-nums font-mono">
                                ${(u.used_quota / 500000).toFixed(2)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>

                      {invitedUsers.total > 10 && (
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs text-muted-foreground tabular-nums">
                            第 {invitedPage} / {Math.ceil(invitedUsers.total / 10)} 页
                          </span>
                          <div className="flex gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => setInvitedPage((p) => Math.max(1, p - 1))}
                              disabled={invitedPage === 1}
                            >
                              <ChevronLeft className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => setInvitedPage((p) => p + 1)}
                              disabled={invitedPage >= Math.ceil(invitedUsers.total / 10)}
                            >
                              <ChevronRight className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="text-xs text-muted-foreground py-5 text-center border border-dashed border-border rounded-lg bg-muted/15">
                      该用户暂无邀请记录
                    </div>
                  )}
                </div>
              )}
            />
          )}
        </TabsContent>

        <TabsContent value="affiliate" className="mt-5">
          <AffiliateStats />
        </TabsContent>

        <TabsContent value="panel-whitelist" className="mt-5">
          <PanelWhitelist />
        </TabsContent>
      </Tabs>
    </div>
  )
}
