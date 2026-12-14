import { useEffect, useState } from 'react'
import { Ticket, Plus, Clock, ShieldAlert } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs'
import { Generator } from './Generator'
import { Redemptions } from './Redemptions'
import { History } from './History'
import { RedemptionMonitor } from './RedemptionMonitor'

type View = 'manage' | 'generator' | 'history' | 'monitor'

const validViews: View[] = ['manage', 'generator', 'history', 'monitor']

function getInitialView(): View {
  const view = new URLSearchParams(window.location.search).get('view')
  if (view && (validViews as string[]).includes(view)) {
    return view as View
  }
  return 'manage'
}

function syncViewToURL(view: View) {
  const params = new URLSearchParams(window.location.search)
  if (view === 'manage') {
    params.delete('view')
  } else {
    params.set('view', view)
  }
  const query = params.toString()
  const next = `${window.location.pathname}${query ? `?${query}` : ''}`
  window.history.replaceState(null, '', next)
}

export function RedemptionCenter() {
  const [view, setView] = useState<View>(() => getInitialView())

  useEffect(() => {
    syncViewToURL(view)
  }, [view])

  useEffect(() => {
    const handlePopState = () => {
      setView(getInitialView())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  return (
    <Tabs value={view} onValueChange={(value) => setView(value as View)} className="space-y-5">
      <div className="flex items-center justify-between border-b border-border pb-3">
        <TabsList>
          <TabsTrigger value="manage" className="gap-1.5">
            <Ticket className="h-3.5 w-3.5" />
            兑换码库存
          </TabsTrigger>
          <TabsTrigger value="generator" className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            批量生成
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            生成记录
          </TabsTrigger>
          <TabsTrigger value="monitor" className="gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" />
            兑换监控
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="manage" className="mt-0">
        <Redemptions onOpenGenerator={() => setView('generator')} />
      </TabsContent>
      <TabsContent value="generator" className="mt-0">
        <Generator />
      </TabsContent>
      <TabsContent value="history" className="mt-0">
        <History />
      </TabsContent>
      <TabsContent value="monitor" className="mt-0">
        <RedemptionMonitor />
      </TabsContent>
    </Tabs>
  )
}
