import { ReactNode, useEffect, useState } from 'react'
import {
  LogOut,
  Menu,
  X,
  Settings,
  Search,
  Sun,
  Moon,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  Maximize2,
  Minimize2,
  ChevronRight,
  LayoutDashboard,
  Sparkles,
} from 'lucide-react'
import { Button } from './ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { cn } from '../lib/utils'
import { useTheme, ThemeMode } from '../contexts/ThemeContext'
import {
  NAV_GROUPS,
  NAV_ITEMS,
  NavGroupId,
  TabType,
  getNavGroup,
  getNavItem,
} from '../lib/navigation'
import { CommandPalette } from './CommandPalette'

export type { TabType }

interface DbStatus {
  connected: boolean
  engine: string
  host: string
  database: string
}

interface LayoutProps {
  children: ReactNode
  activeTab: TabType
  onTabChange: (tab: TabType) => void
  onLogout: () => void
}

const HIDDEN_TABS_KEY = 'newapi_tools_sidebar_hidden_tabs_v2'

const GROUP_DOT_COLORS: Record<NavGroupId, string> = {
  overview: 'bg-indigo-500',
  observability: 'bg-sky-500',
  security: 'bg-rose-500',
  identity: 'bg-violet-500',
  billing: 'bg-emerald-500',
}

function loadHiddenTabs(): Set<TabType> {
  try {
    const raw = localStorage.getItem(HIDDEN_TABS_KEY)
    if (!raw) return new Set()
    const saved = JSON.parse(raw)
    if (Array.isArray(saved)) {
      return new Set(saved.filter((id) => id !== 'dashboard'))
    }
  } catch {
    /* ignore */
  }
  return new Set()
}

export function Layout({ children, activeTab, onTabChange, onLogout }: LayoutProps) {
  const {
    theme,
    setTheme,
    contentWidth,
    setContentWidth,
    sidebarCollapsed,
    toggleSidebarCollapsed,
  } = useTheme()

  const [dbStatus, setDbStatus] = useState<DbStatus | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [commandOpen, setCommandOpen] = useState(false)
  const [hiddenTabs, setHiddenTabs] = useState<Set<TabType>>(loadHiddenTabs)

  const currentNav = getNavItem(activeTab)
  const currentGroup = currentNav ? getNavGroup(currentNav.group) : undefined

  const toggleTabHidden = (id: TabType) => {
    setHiddenTabs((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      localStorage.setItem(HIDDEN_TABS_KEY, JSON.stringify(Array.from(next)))
      return next
    })
  }

  const toggleAllTabs = () => {
    setHiddenTabs((prev) => {
      const next: Set<TabType> =
        prev.size > 0
          ? new Set()
          : new Set(NAV_ITEMS.filter((t) => t.id !== 'dashboard').map((t) => t.id))
      localStorage.setItem(HIDDEN_TABS_KEY, JSON.stringify(Array.from(next)))
      return next
    })
  }

  useEffect(() => {
    if (activeTab !== 'dashboard' && hiddenTabs.has(activeTab)) {
      onTabChange('dashboard')
    }
  }, [hiddenTabs, activeTab, onTabChange])

  useEffect(() => {
    if (!mobileNavOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [mobileNavOpen])

  useEffect(() => {
    setMobileNavOpen(false)
  }, [activeTab])

  useEffect(() => {
    const fetchDbStatus = async () => {
      try {
        const apiUrl = import.meta.env.VITE_API_URL || ''
        const response = await fetch(`${apiUrl}/api/health/db`)
        const data = await response.json()
        if (data.success) {
          setDbStatus({
            connected: true,
            engine: data.engine || 'DB',
            host: data.host || '',
            database: data.database || '',
          })
        } else {
          setDbStatus({ connected: false, engine: '', host: '', database: '' })
        }
      } catch {
        setDbStatus({ connected: false, engine: '', host: '', database: '' })
      }
    }
    void fetchDbStatus()
  }, [])

  const renderSidebarGroups = (collapsed: boolean) =>
    NAV_GROUPS.map((group) => {
      const items = NAV_ITEMS.filter(
        (item) => item.group === group.id && (item.id === 'dashboard' || !hiddenTabs.has(item.id))
      )
      if (items.length === 0) return null

      return (
        <div key={group.id} className="mb-4 last:mb-0">
          {!collapsed ? (
            <div className="px-2.5 mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground/85 select-none">
              <span className={cn('h-1.5 w-1.5 rounded-full opacity-80', GROUP_DOT_COLORS[group.id])} />
              <span>{group.label}</span>
            </div>
          ) : (
            <div className="mx-auto my-2.5 h-px w-6 bg-border/80" />
          )}

          <div className="space-y-0.5">
            {items.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTabChange(id)}
                  title={collapsed ? label : undefined}
                  className={cn(
                    'group relative w-full flex items-center rounded-xl text-[13px] transition-all duration-150 select-none outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    collapsed ? 'justify-center h-9 px-0' : 'gap-2.5 h-9 px-2.5',
                    isActive
                      ? 'bg-gradient-to-r from-primary/15 via-primary/[0.08] to-violet-500/[0.04] dark:from-primary/25 dark:via-primary/15 dark:to-transparent text-primary dark:text-indigo-200 font-semibold border border-primary/20 shadow-[0_1px_3px_rgba(79,70,229,0.08)]'
                      : 'text-muted-foreground font-medium border border-transparent hover:bg-card/80 dark:hover:bg-white/[0.04] hover:text-foreground'
                  )}
                >
                  {isActive && !collapsed && (
                    <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-gradient-to-b from-indigo-500 to-violet-500 shadow-[0_0_8px_rgba(99,102,241,0.65)]" />
                  )}
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105',
                      isActive
                        ? 'text-primary dark:text-indigo-300'
                        : 'text-muted-foreground group-hover:text-foreground'
                    )}
                  />
                  {!collapsed && <span className="truncate flex-1 text-left">{label}</span>}
                </button>
              )
            })}
          </div>
        </div>
      )
    })

  const themeOptions: { value: ThemeMode; icon: typeof Sun; label: string }[] = [
    { value: 'light', icon: Sun, label: '浅色' },
    { value: 'dark', icon: Moon, label: '深色' },
    { value: 'system', icon: Monitor, label: '跟随系统' },
  ]

  return (
    <div className="min-h-screen app-shell-bg text-foreground flex">
      {/* ── Architectural Outer Sidebar ── */}
      <aside
        className={cn(
          'hidden md:flex flex-col shrink-0 sticky top-0 h-screen transition-[width] duration-200 ease-out z-30',
          sidebarCollapsed ? 'w-[68px]' : 'w-[238px]'
        )}
      >
        {/* Brand Header */}
        <div
          className={cn(
            'h-16 flex items-center shrink-0',
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          )}
        >
          <button
            type="button"
            onClick={() => onTabChange('dashboard')}
            className="flex items-center gap-2.5 min-w-0 text-left focus:outline-none group"
            title="NewAPI-Tool"
          >
            <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-primary to-violet-600 p-1.5 shadow-[0_3px_12px_-2px_rgba(79,70,229,0.45),inset_0_1px_0_rgba(255,255,255,0.35)] shrink-0 transition-transform duration-200 group-hover:scale-105">
              <img src="/tool.svg" alt="NewAPI-Tool" className="h-4 w-4 brightness-0 invert" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold tracking-tight text-foreground truncate leading-none">
                    NewAPI-Tool
                  </span>
                  <span className="inline-flex items-center rounded-md bg-primary/15 border border-primary/20 px-1 py-0.5 text-[9px] font-bold text-primary dark:text-indigo-300 leading-none">
                    PRO
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground mt-1 truncate">
                  智能运营与风控中台
                </div>
              </div>
            )}
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground transition-colors"
              title="折叠侧边栏"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Sidebar Quick Cmd+K Pill when expanded */}
        {!sidebarCollapsed && (
          <div className="px-3 pb-2">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="w-full flex items-center justify-between h-9 py-1.5 px-2.5 rounded-xl border border-border/80 bg-card/85 hover:bg-card hover:border-primary/35 text-xs text-muted-foreground hover:text-foreground shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="h-3.5 w-3.5 text-primary/80 shrink-0" />
                <span className="truncate">全局速查...</span>
              </span>
              <kbd className="inline-flex h-5 items-center rounded-md border border-border bg-muted/80 px-1.5 font-mono text-[10px] text-muted-foreground">
                ⌘K
              </kbd>
            </button>
          </div>
        )}

        {/* Navigation Groups */}
        <nav
          aria-label="主导航"
          className={cn(
            'flex-1 overflow-y-auto custom-scrollbar py-2',
            sidebarCollapsed ? 'px-2.5' : 'px-3'
          )}
        >
          {renderSidebarGroups(sidebarCollapsed)}
        </nav>

        {/* Sidebar Footer: Live DB Card + Expand Button */}
        <div className="p-3 space-y-2 shrink-0">
          {sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              className="w-full flex h-8 items-center justify-center rounded-xl text-muted-foreground hover:bg-card hover:text-foreground transition-colors"
              title="展开侧边栏"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}

          {dbStatus && (
            <div
              className={cn(
                'flex items-center rounded-xl border border-border/80 bg-card/80 backdrop-blur-sm shadow-[0_1px_2px_rgba(15,23,42,0.03)] text-xs',
                sidebarCollapsed ? 'justify-center h-9 px-0' : 'justify-between px-3 py-2'
              )}
              title={
                dbStatus.connected
                  ? `数据库已连接 (${dbStatus.engine.toUpperCase()})`
                  : '数据库离线'
              }
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-2 w-2 shrink-0">
                  {dbStatus.connected && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  )}
                  <span
                    className={cn(
                      'relative inline-flex rounded-full h-2 w-2',
                      dbStatus.connected ? 'bg-emerald-500' : 'bg-rose-500'
                    )}
                  />
                </span>
                {!sidebarCollapsed && (
                  <span className="font-mono text-[11px] font-semibold text-foreground/85 truncate">
                    {dbStatus.connected ? dbStatus.engine.toUpperCase() : 'DB OFFLINE'}
                  </span>
                )}
              </div>
              {!sidebarCollapsed && dbStatus.connected && (
                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-600 dark:text-emerald-300 font-medium">
                  实时直连
                </span>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* ── Inset Rounded Elevated Main Workspace Canvas ── */}
      <div className="flex-1 flex flex-col min-w-0 md:py-2.5 md:pr-2.5">
        <div className="flex-1 flex flex-col min-w-0 bg-background canvas-aurora md:rounded-2xl md:border md:border-border/90 md:shadow-[0_2px_20px_-4px_rgba(15,23,42,0.06)] dark:md:shadow-[0_16px_40px_-10px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-x-clip">
          {/* Frosted Sticky Top Bar inside Canvas */}
          <header className="sticky top-0 z-20 h-14 border-b border-border/75 bg-background/75 backdrop-blur-xl md:rounded-t-2xl">
            <div
              className={cn(
                'h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-3',
                contentWidth === 'contained' ? 'max-w-[1600px]' : 'max-w-none'
              )}
            >
              {/* Left: Mobile Trigger + Styled Breadcrumb */}
              <div className="flex items-center gap-2.5 min-w-0">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setMobileNavOpen(true)}
                  className="md:hidden -ml-1.5 h-8 w-8 px-0"
                  aria-label="打开菜单"
                >
                  <Menu className="h-4 w-4" />
                </Button>

                <div className="flex items-center gap-2 text-sm min-w-0">
                  {currentGroup && (
                    <>
                      <span className="hidden lg:inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-md bg-muted/70 border border-border/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            GROUP_DOT_COLORS[currentGroup.id]
                          )}
                        />
                        {currentGroup.label}
                      </span>
                      <ChevronRight className="hidden lg:inline h-3.5 w-3.5 text-muted-foreground/50 shrink-0" />
                    </>
                  )}
                  <span className="font-semibold text-foreground whitespace-nowrap truncate min-w-[4.5rem]">
                    {currentNav?.label || '仪表盘'}
                  </span>
                </div>
              </div>

              {/* Right: Command Trigger + Theme / Width / Notifications */}
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className="inline-flex items-center justify-between gap-3 h-8 rounded-xl border border-border/85 bg-card/90 px-2.5 sm:px-3 text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all w-9 sm:w-40 lg:w-56 xl:w-[272px]"
                  title="快捷搜索与跨模块画像速查 (⌘K / Ctrl+K)"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span className="hidden sm:inline truncate">搜菜单 / 用户 / 令牌 / IP...</span>
                  </span>
                  <kbd className="hidden sm:inline-flex h-5 items-center rounded-md border border-border bg-muted px-1.5 font-mono text-[10px] text-muted-foreground shrink-0">
                    ⌘K
                  </kbd>
                </button>

                {/* Width Toggle */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setContentWidth(contentWidth === 'contained' ? 'full' : 'contained')
                  }
                  className="hidden xl:inline-flex h-8 w-8 px-0 text-muted-foreground hover:text-foreground"
                  title={
                    contentWidth === 'contained'
                      ? '当前：标准宽屏 (1600px)，点击铺满全宽'
                      : '当前：铺满全宽，点击切换标准宽屏 (1600px)'
                  }
                >
                  {contentWidth === 'contained' ? (
                    <Maximize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Minimize2 className="h-3.5 w-3.5" />
                  )}
                </Button>

                {/* Theme Segmented Switcher */}
                <div
                  className="inline-flex items-center rounded-xl border border-border/85 bg-muted/65 p-0.5 h-8"
                  role="group"
                  aria-label="主题模式"
                >
                  {themeOptions.map(({ value, icon: Icon, label }) => {
                    const active = theme === value
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setTheme(value)}
                        title={`主题：${label}`}
                        className={cn(
                          'inline-flex h-[26px] w-7 py-1 items-center justify-center rounded-lg transition-all',
                          active
                            ? 'bg-card text-primary dark:text-indigo-300 shadow-sm'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    )
                  })}
                </div>

                {/* Navigation Visibility Settings */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSettingsOpen(true)}
                  className="h-8 w-8 px-0 text-muted-foreground hover:text-foreground"
                  title="导航模块管理"
                >
                  <Settings className="h-3.5 w-3.5" />
                </Button>

                {/* Logout */}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onLogout}
                  className="h-8 px-2.5 text-xs text-muted-foreground hover:text-rose-600 dark:hover:text-rose-400"
                  title="退出登录"
                >
                  <LogOut className="h-3.5 w-3.5 sm:mr-1.5" />
                  <span className="hidden sm:inline">退出</span>
                </Button>
              </div>
            </div>
          </header>

          {/* Main Content Area */}
          <main
            className={cn(
              'flex-1 w-full mx-auto px-4 sm:px-7 py-6 sm:py-7',
              contentWidth === 'contained' ? 'max-w-[1600px]' : 'max-w-none'
            )}
          >
            {children}
          </main>
        </div>
      </div>

      {/* ── Mobile Slide-in Navigation Drawer ── */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[82vw] app-shell-bg border-r border-border shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 h-14 border-b border-border/70">
              <div className="flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 p-1.5">
                  <img src="/tool.svg" alt="" className="h-4 w-4 brightness-0 invert" />
                </div>
                <span className="text-sm font-bold">NewAPI-Tool</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 px-0"
                onClick={() => setMobileNavOpen(false)}
                aria-label="关闭菜单"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <nav className="flex-1 overflow-y-auto custom-scrollbar p-3">
              {renderSidebarGroups(false)}
            </nav>
            {dbStatus && (
              <div className="px-4 py-3 border-t border-border/70 text-xs text-muted-foreground flex items-center gap-2">
                <span
                  className={cn(
                    'inline-block h-2 w-2 rounded-full',
                    dbStatus.connected ? 'bg-emerald-500' : 'bg-rose-500'
                  )}
                />
                {dbStatus.connected ? `${dbStatus.engine.toUpperCase()} · 已连接` : '数据库离线'}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ── Global Cmd+K Command Palette ── */}
      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onNavigate={onTabChange}
        hiddenTabs={hiddenTabs}
      />

      {/* ── Module Visibility Settings Modal ── */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-primary" />
              导航模块管理
            </DialogTitle>
            <DialogDescription>
              按需隐藏不常用的功能模块（配置保存在当前浏览器，默认全部开启）。
            </DialogDescription>
          </DialogHeader>

          <div className="border-b border-border pb-2">
            <button
              type="button"
              onClick={toggleAllTabs}
              className="w-full flex items-center gap-3 px-2.5 py-2 text-xs font-semibold hover:bg-accent transition-colors rounded-lg"
            >
              <LayoutDashboard
                className={cn(
                  'h-4 w-4 shrink-0',
                  hiddenTabs.size === 0 ? 'text-primary' : 'text-muted-foreground'
                )}
              />
              <span className="flex-1 text-left">启用全部功能模块</span>
              <span
                className={cn(
                  'relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors',
                  hiddenTabs.size === 0 ? 'bg-primary' : 'bg-muted-foreground/30'
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all',
                    hiddenTabs.size === 0 ? 'left-[18px]' : 'left-0.5'
                  )}
                />
              </span>
            </button>
          </div>

          <div className="max-h-[52vh] overflow-y-auto custom-scrollbar space-y-3 pr-1">
            {NAV_GROUPS.filter((g) => g.id !== 'overview').map((group) => {
              const groupItems = NAV_ITEMS.filter((t) => t.group === group.id)
              return (
                <div key={group.id}>
                  <div className="px-2 pb-1 text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                    <span className={cn('h-1.5 w-1.5 rounded-full', GROUP_DOT_COLORS[group.id])} />
                    {group.label}
                  </div>
                  <div className="divide-y divide-border/60 rounded-xl border border-border overflow-hidden">
                    {groupItems.map(({ id, label, icon: Icon }) => {
                      const enabled = !hiddenTabs.has(id)
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => toggleTabHidden(id)}
                          className="w-full flex items-center gap-3 px-3 py-2 text-xs bg-card hover:bg-accent/50 transition-colors"
                        >
                          <Icon
                            className={cn(
                              'h-3.5 w-3.5 shrink-0',
                              enabled ? 'text-primary' : 'text-muted-foreground/50'
                            )}
                          />
                          <span
                            className={cn(
                              'flex-1 text-left font-medium',
                              !enabled && 'text-muted-foreground line-through'
                            )}
                          >
                            {label}
                          </span>
                          <span
                            className={cn(
                              'relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors',
                              enabled ? 'bg-primary' : 'bg-muted-foreground/30'
                            )}
                          >
                            <span
                              className={cn(
                                'absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-all',
                                enabled ? 'left-[14px]' : 'left-0.5'
                              )}
                            />
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
