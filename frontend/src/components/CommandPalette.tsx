import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import {
  Search,
  User,
  Key,
  Globe,
  Sun,
  Moon,
  Monitor,
  Maximize2,
  Minimize2,
  Rows3,
  Rows4,
  PanelLeft,
  ArrowRight,
  Loader2,
  CornerDownLeft,
} from 'lucide-react'
import { NAV_GROUPS, NAV_ITEMS, TabType } from '../lib/navigation'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import { useInspector } from '../contexts/InspectorContext'
import { cn } from '../lib/utils'

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onNavigate: (tab: TabType) => void
  hiddenTabs: Set<TabType>
}

interface SearchUserHit {
  id: number
  username: string
  display_name?: string | null
  status?: number
}

interface SearchTokenHit {
  id: number
  name: string
  key: string
  username?: string
  user_id?: number
  status?: number
}

interface CommandItem {
  id: string
  section: string
  title: string
  subtitle?: string
  icon: React.ElementType
  badge?: string
  onSelect: () => void
}

function looksLikeIP(q: string): boolean {
  const s = q.trim()
  if (!s) return false
  // IPv4
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(s)) {
    return s.split('.').every((part) => Number(part) >= 0 && Number(part) <= 255)
  }
  // IPv6 (contains at least two colons and hex chars)
  if (s.includes(':') && /^[0-9a-fA-F:]+$/.test(s) && s.split(':').length >= 3) {
    return true
  }
  return false
}

export function CommandPalette({
  open,
  onOpenChange,
  onNavigate,
  hiddenTabs,
}: CommandPaletteProps) {
  const { token } = useAuth()
  const {
    theme,
    setTheme,
    contentWidth,
    setContentWidth,
    tableDensity,
    setTableDensity,
    sidebarCollapsed,
    toggleSidebarCollapsed,
  } = useTheme()
  const { inspectUser, inspectToken, inspectIP } = useInspector()

  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [searching, setSearching] = useState(false)
  const [userHits, setUserHits] = useState<SearchUserHit[]>([])
  const [tokenHits, setTokenHits] = useState<SearchTokenHit[]>([])

  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const apiUrl = import.meta.env.VITE_API_URL || ''

  // Global Cmd+K / Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onOpenChange])

  useEffect(() => {
    if (!open) {
      setQuery('')
      setUserHits([])
      setTokenHits([])
      setSelectedIndex(0)
      setSearching(false)
    } else {
      setTimeout(() => inputRef.current?.focus(), 10)
    }
  }, [open])

  // Debounced live entity search (Users + Tokens)
  useEffect(() => {
    if (!open || !token) return
    const raw = query.trim()
    if (!raw) {
      setUserHits([])
      setTokenHits([])
      setSearching(false)
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSearching(true)
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      }

      const cleanUserQuery = raw.startsWith('#') ? raw.slice(1).trim() : raw
      const isTokenKey = raw.startsWith('sk-') || (raw.length >= 24 && /^[a-zA-Z0-9_-]+$/.test(raw))

      try {
        const userPromise = cleanUserQuery
          ? Promise.all([
              fetch(
                `${apiUrl}/api/users?page=1&page_size=4&search=${encodeURIComponent(cleanUserQuery)}`,
                { headers, signal: controller.signal }
              )
                .then((r) => r.json())
                .catch(() => null),
              // Fallback search that also finds admin/whitelisted accounts
              fetch(
                `${apiUrl}/api/ai-ban/whitelist/search?q=${encodeURIComponent(cleanUserQuery)}`,
                { headers, signal: controller.signal }
              )
                .then((r) => r.json())
                .catch(() => null),
            ])
          : Promise.resolve([null, null])

        const rawKey = raw.startsWith('sk-') ? raw.slice(3) : raw
        const tokenPromise = isTokenKey
          ? fetch(`${apiUrl}/api/tokens/lookup`, {
              method: 'POST',
              headers,
              body: JSON.stringify({ keys: [raw, rawKey] }),
              signal: controller.signal,
            })
              .then((r) => r.json())
              .catch(() => null)
          : fetch(
              `${apiUrl}/api/tokens?page=1&page_size=4&name=${encodeURIComponent(raw)}`,
              { headers, signal: controller.signal }
            )
              .then((r) => r.json())
              .catch(() => null)

        const [[uRes1, uRes2], tRes] = await Promise.all([userPromise, tokenPromise])
        if (controller.signal.aborted) return

        const mergedUsers = new Map<number, SearchUserHit>()
        const items1 = uRes1?.data?.items || uRes1?.data?.users || []
        for (const u of items1) {
          if (u?.id) mergedUsers.set(Number(u.id), u)
        }
        const items2 = Array.isArray(uRes2?.data) ? uRes2.data : uRes2?.data?.items || []
        for (const u of items2) {
          if (u?.id && !mergedUsers.has(Number(u.id))) {
            mergedUsers.set(Number(u.id), u)
          }
        }
        setUserHits(Array.from(mergedUsers.values()).slice(0, 5))

        const rawTokens = Array.isArray(tRes?.data)
          ? tRes.data
          : tRes?.data?.items || []
        setTokenHits(rawTokens.slice(0, 4))
      } finally {
        if (!controller.signal.aborted) setSearching(false)
      }
    }, 200)

    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [apiUrl, open, query, token])

  const closeAndRun = useCallback(
    (fn: () => void) => {
      onOpenChange(false)
      fn()
    },
    [onOpenChange]
  )

  const commands = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase()
    const list: CommandItem[] = []

    // 1. Direct IP action if query looks like IPv4/IPv6
    if (looksLikeIP(query)) {
      const ip = query.trim()
      list.push({
        id: `ip-peek-${ip}`,
        section: '实体速查',
        title: `查看 IP 画像：${ip}`,
        subtitle: '在右侧抽屉反查地理位置、关联账号与令牌',
        icon: Globe,
        badge: 'IP 画像',
        onSelect: () => closeAndRun(() => inspectIP(ip)),
      })
    }

    // 2. Direct User ID quick jump if query is `#123`
    if (/^#\d+$/.test(query.trim())) {
      const uid = Number(query.trim().slice(1))
      if (uid > 0 && !userHits.some((u) => Number(u.id) === uid)) {
        list.push({
          id: `user-direct-${uid}`,
          section: '实体速查',
          title: `查看用户 #${uid} 行为画像`,
          subtitle: '直接打开右侧用户分析抽屉',
          icon: User,
          badge: '用户 ID',
          onSelect: () => closeAndRun(() => inspectUser(uid, `用户 #${uid}`)),
        })
      }
    }

    // 3. Matched Users
    for (const u of userHits) {
      list.push({
        id: `user-${u.id}`,
        section: '匹配用户',
        title: u.username || `用户 #${u.id}`,
        subtitle: `ID #${u.id}${u.display_name && u.display_name !== u.username ? ` · ${u.display_name}` : ''}`,
        icon: User,
        badge: u.status === 2 ? '已封禁' : '用户画像',
        onSelect: () => closeAndRun(() => inspectUser(Number(u.id), u.username)),
      })
    }

    // 4. Matched Tokens
    for (const t of tokenHits) {
      list.push({
        id: `token-${t.id}`,
        section: '匹配令牌',
        title: t.name || `令牌 #${t.id}`,
        subtitle: `${t.username ? `@${t.username} · ` : ''}#${t.id}`,
        icon: Key,
        badge: t.status === 1 ? '令牌画像' : '已禁用',
        onSelect: () => closeAndRun(() => inspectToken(Number(t.id), t.name)),
      })
    }

    // 5. Navigation items
    const groupLabelMap = new Map(NAV_GROUPS.map((g) => [g.id, g.label]))
    for (const nav of NAV_ITEMS) {
      if (nav.id !== 'dashboard' && hiddenTabs.has(nav.id)) continue
      const groupLabel = groupLabelMap.get(nav.group) || ''
      const haystack = [nav.label, nav.description, groupLabel, ...nav.keywords]
        .join(' ')
        .toLowerCase()
      if (!q || haystack.includes(q)) {
        list.push({
          id: `nav-${nav.id}`,
          section: '页面导航',
          title: nav.label,
          subtitle: nav.description,
          icon: nav.icon,
          badge: groupLabel,
          onSelect: () => closeAndRun(() => onNavigate(nav.id)),
        })
      }
    }

    // 6. Quick workspace actions
    const quickActions: CommandItem[] = [
      {
        id: 'act-theme-light',
        section: '界面偏好',
        title: '切换为浅色主题',
        icon: Sun,
        badge: theme === 'light' ? '当前' : undefined,
        onSelect: () => closeAndRun(() => setTheme('light')),
      },
      {
        id: 'act-theme-dark',
        section: '界面偏好',
        title: '切换为深色主题',
        icon: Moon,
        badge: theme === 'dark' ? '当前' : undefined,
        onSelect: () => closeAndRun(() => setTheme('dark')),
      },
      {
        id: 'act-theme-system',
        section: '界面偏好',
        title: '主题跟随系统',
        icon: Monitor,
        badge: theme === 'system' ? '当前' : undefined,
        onSelect: () => closeAndRun(() => setTheme('system')),
      },
      {
        id: 'act-width',
        section: '界面偏好',
        title: contentWidth === 'contained' ? '切换为全宽工作区' : '切换为标准宽屏 (1600px)',
        icon: contentWidth === 'contained' ? Maximize2 : Minimize2,
        onSelect: () =>
          closeAndRun(() =>
            setContentWidth(contentWidth === 'contained' ? 'full' : 'contained')
          ),
      },
      {
        id: 'act-density',
        section: '界面偏好',
        title: tableDensity === 'comfortable' ? '表格切换为紧凑密度' : '表格切换为舒适密度',
        icon: tableDensity === 'comfortable' ? Rows4 : Rows3,
        onSelect: () =>
          closeAndRun(() =>
            setTableDensity(tableDensity === 'comfortable' ? 'compact' : 'comfortable')
          ),
      },
      {
        id: 'act-sidebar',
        section: '界面偏好',
        title: sidebarCollapsed ? '展开左侧导航栏' : '折叠左侧导航栏',
        icon: PanelLeft,
        onSelect: () => closeAndRun(() => toggleSidebarCollapsed()),
      },
    ]

    for (const act of quickActions) {
      if (!q || act.title.toLowerCase().includes(q) || 'theme dark light 主题 密度 宽屏 侧边栏'.includes(q)) {
        list.push(act)
      }
    }

    return list
  }, [
    query,
    userHits,
    tokenHits,
    hiddenTabs,
    theme,
    contentWidth,
    tableDensity,
    sidebarCollapsed,
    closeAndRun,
    inspectIP,
    inspectUser,
    inspectToken,
    onNavigate,
    setTheme,
    setContentWidth,
    setTableDensity,
    toggleSidebarCollapsed,
  ])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query, userHits.length, tokenHits.length])

  // Keep active row visible
  useEffect(() => {
    const container = listRef.current
    if (!container) return
    const activeEl = container.querySelector<HTMLElement>(`[data-cmd-index="${selectedIndex}"]`)
    activeEl?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (commands.length === 0 ? 0 : (prev + 1) % commands.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) =>
        commands.length === 0 ? 0 : (prev - 1 + commands.length) % commands.length
      )
    } else if (e.key === 'Enter' && commands[selectedIndex]) {
      e.preventDefault()
      commands[selectedIndex].onSelect()
    }
  }

  // Group commands while preserving flat index
  const groupedCommands = useMemo(() => {
    const groups: { section: string; items: { item: CommandItem; flatIndex: number }[] }[] = []
    commands.forEach((item, flatIndex) => {
      const last = groups[groups.length - 1]
      if (last && last.section === item.section) {
        last.items.push({ item, flatIndex })
      } else {
        groups.push({ section: item.section, items: [{ item, flatIndex }] })
      }
    })
    return groups
  }, [commands])

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1.5px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-label="全局命令面板"
          className="fixed left-1/2 top-[14vh] z-50 w-[calc(100vw-1.5rem)] max-w-[600px] -translate-x-1/2 rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl overflow-hidden focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 duration-150"
        >
          <DialogPrimitive.Title className="sr-only">全局命令与快捷搜索</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            搜索页面、用户、令牌或 IP 地址
          </DialogPrimitive.Description>

          {/* Search Input Bar */}
          <div className="flex items-center gap-2.5 border-b border-border px-3.5 h-12">
            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="跳转页面，或输入用户名 / #ID / sk-令牌 / IP 直达画像..."
              className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {searching && <Loader2 className="h-4 w-4 text-muted-foreground animate-spin shrink-0" />}
            <kbd className="hidden sm:inline-flex h-5 items-center rounded border border-border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground">
              ESC
            </kbd>
          </div>

          {/* Results List */}
          <div
            ref={listRef}
            className="max-h-[380px] overflow-y-auto custom-scrollbar p-1.5"
          >
            {groupedCommands.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                未找到匹配的页面、用户或令牌
              </div>
            ) : (
              groupedCommands.map((group) => (
                <div key={group.section} className="mb-1.5 last:mb-0">
                  <div className="px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                    {group.section}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map(({ item, flatIndex }) => {
                      const Icon = item.icon
                      const active = flatIndex === selectedIndex
                      return (
                        <button
                          key={item.id}
                          type="button"
                          data-cmd-index={flatIndex}
                          onMouseEnter={() => setSelectedIndex(flatIndex)}
                          onClick={item.onSelect}
                          className={cn(
                            'w-full flex items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                            active
                              ? 'bg-accent text-accent-foreground'
                              : 'text-foreground/90 hover:bg-accent/60'
                          )}
                        >
                          <div
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-md border',
                              active
                                ? 'border-border bg-card text-foreground'
                                : 'border-border/60 bg-muted/50 text-muted-foreground'
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium truncate">{item.title}</div>
                            {item.subtitle && (
                              <div className="text-xs text-muted-foreground truncate">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                          {item.badge && (
                            <span className="shrink-0 rounded border border-border bg-muted/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {item.badge}
                            </span>
                          )}
                          {active && (
                            <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer Hints */}
          <div className="flex items-center justify-between border-t border-border bg-muted/30 px-3.5 py-2 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px]">↑↓</kbd>
                选择
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-border bg-card px-1 py-0.5 font-mono text-[10px]">
                  <CornerDownLeft className="h-2.5 w-2.5 inline" />
                </kbd>
                确认
              </span>
            </div>
            <span className="hidden sm:inline">支持直接输入 IP / #用户ID / sk-令牌 抽屉速查</span>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
