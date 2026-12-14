import { useState, useEffect, Suspense } from 'react'
import { Login, Layout, TabType, Dashboard } from './components'
import { useAuth } from './contexts/AuthContext'
import { InspectorProvider } from './contexts/InspectorContext'
import { WarmupScreen } from './components/WarmupScreen'
import { VALID_TABS } from './lib/navigation'
import { Skeleton } from './components/ui/skeleton'
import { lazyWithReload } from './lib/lazyWithReload'
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary'

// 懒加载非首屏模块，降低首屏体积
const TopUps = lazyWithReload(() => import('./components/TopUps').then((m) => ({ default: m.TopUps })))
const RedemptionCenter = lazyWithReload(() =>
  import('./components/RedemptionCenter').then((m) => ({ default: m.RedemptionCenter }))
)
const Analytics = lazyWithReload(() =>
  import('./components/Analytics').then((m) => ({ default: m.Analytics }))
)
const UserManagement = lazyWithReload(() =>
  import('./components/UserManagement').then((m) => ({ default: m.UserManagement }))
)
const RealtimeRanking = lazyWithReload(() =>
  import('./components/RealtimeRanking').then((m) => ({ default: m.RealtimeRanking }))
)
const IPAnalysis = lazyWithReload(() =>
  import('./components/IPAnalysis').then((m) => ({ default: m.IPAnalysis }))
)
const AutoGroup = lazyWithReload(() =>
  import('./components/AutoGroup').then((m) => ({ default: m.AutoGroup }))
)
const Tokens = lazyWithReload(() => import('./components/Tokens').then((m) => ({ default: m.Tokens })))
const ChannelMonitor = lazyWithReload(() =>
  import('./components/ChannelMonitor').then((m) => ({ default: m.ChannelMonitor }))
)
const CheckinAnalytics = lazyWithReload(() =>
  import('./components/CheckinAnalytics').then((m) => ({ default: m.CheckinAnalytics }))
)
const TaskLogs = lazyWithReload(() =>
  import('./components/TaskLogs').then((m) => ({ default: m.TaskLogs }))
)
const PerfObservability = lazyWithReload(() =>
  import('./components/PerfObservability').then((m) => ({ default: m.PerfObservability }))
)
const NativeAuditLogs = lazyWithReload(() =>
  import('./components/NativeAuditLogs').then((m) => ({ default: m.NativeAuditLogs }))
)
const Subscriptions = lazyWithReload(() =>
  import('./components/Subscriptions').then((m) => ({ default: m.Subscriptions }))
)

// 旧路径迁移
const legacyRedirects: Record<string, string> = {
  generator: '/redemptions?view=generator',
  history: '/redemptions?view=history',
}

const getInitialTab = (): TabType => {
  const pathname = window.location.pathname.slice(1)
  const mainPath = pathname.split('/')[0]

  if (legacyRedirects[mainPath]) {
    window.history.replaceState(null, '', legacyRedirects[mainPath])
    return 'redemptions'
  }

  if (VALID_TABS.includes(mainPath as TabType)) {
    return mainPath as TabType
  }

  const hash = window.location.hash.slice(1)
  const hashMain = hash.split('/')[0].replace('risk-', 'risk/')
  if (legacyRedirects[hashMain]) {
    window.history.replaceState(null, '', legacyRedirects[hashMain])
    return 'redemptions'
  }
  if (VALID_TABS.includes(hashMain as TabType)) {
    const subPath = hash.includes('/') ? hash.split('/').slice(1).join('/') : ''
    const newPath = subPath ? `/${hashMain}/${subPath}` : `/${hashMain}`
    window.history.replaceState(null, '', newPath)
    return hashMain as TabType
  }
  return 'dashboard'
}

function App() {
  const { isAuthenticated, token, login, logout } = useAuth()
  const [activeTab, setActiveTab] = useState<TabType>(getInitialTab)
  const [warmupState, setWarmupState] = useState<'checking' | 'warming' | 'ready'>('checking')

  const apiUrl = import.meta.env.VITE_API_URL || ''

  useEffect(() => {
    if (!isAuthenticated || !token) return

    const checkWarmupStatus = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/system/warmup-status`, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        })

        if (response.status === 401) {
          logout()
          return
        }

        const data = await response.json()
        if (data.success && data.data.status === 'ready') {
          setWarmupState('ready')
        } else {
          setWarmupState('warming')
        }
      } catch {
        setWarmupState('warming')
      }
    }

    void checkWarmupStatus()
  }, [isAuthenticated, token, apiUrl, logout])

  useEffect(() => {
    const pathname = window.location.pathname.slice(1)
    const currentMainPath = pathname.split('/')[0]
    if (currentMainPath !== activeTab) {
      window.history.pushState(null, '', `/${activeTab}`)
    }
  }, [activeTab])

  useEffect(() => {
    const handlePopState = () => {
      const pathname = window.location.pathname.slice(1)
      const mainPath = pathname.split('/')[0]
      if (VALID_TABS.includes(mainPath as TabType)) {
        setActiveTab(mainPath as TabType)
      } else {
        setActiveTab('dashboard')
      }
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  if (!isAuthenticated) {
    return <Login onLogin={login} />
  }

  if (warmupState === 'checking') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
          <div className="h-4 w-4 rounded-full border-2 border-border border-t-foreground animate-spin" />
          <span>正在连接控制台...</span>
        </div>
      </div>
    )
  }

  if (warmupState === 'warming') {
    return <WarmupScreen onReady={() => setWarmupState('ready')} />
  }

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <Dashboard onNavigate={setActiveTab} />
      case 'redemptions':
        return <RedemptionCenter />
      case 'topups':
        return <TopUps />
      case 'risk':
        return <RealtimeRanking />
      case 'ip-analysis':
        return <IPAnalysis />
      case 'analytics':
        return <Analytics />
      case 'users':
        return <UserManagement />
      case 'tokens':
        return <Tokens />
      case 'auto-group':
        return <AutoGroup />
      case 'channels':
        return <ChannelMonitor />
      case 'checkins':
        return <CheckinAnalytics />
      case 'task-logs':
        return <TaskLogs />
      case 'perf-observability':
        return <PerfObservability />
      case 'audit-logs':
        return <NativeAuditLogs />
      case 'subscriptions':
        return <Subscriptions />
      default:
        return <Dashboard onNavigate={setActiveTab} />
    }
  }

  return (
    <InspectorProvider>
      <Layout activeTab={activeTab} onTabChange={setActiveTab} onLogout={logout}>
        <ChunkErrorBoundary key={activeTab}>
          <Suspense
            fallback={
              <div className="space-y-4">
                <Skeleton className="h-8 w-48" />
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                  <Skeleton className="h-24" />
                </div>
                <Skeleton className="h-80" />
              </div>
            }
          >
            {renderContent()}
          </Suspense>
        </ChunkErrorBoundary>
      </Layout>
    </InspectorProvider>
  )
}

export default App
