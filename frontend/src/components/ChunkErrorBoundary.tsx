import { Component, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from './ui/button'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

// 页面模块加载失败（且自动刷新已尝试过）时显示可手动重试的提示，
// 而不是整页白屏；侧边导航仍可用。
export class ChunkErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed py-16 text-center">
        <p className="text-sm font-medium">页面加载失败</p>
        <p className="max-w-sm text-xs text-muted-foreground">
          可能是系统刚刚更新了版本，或网络不稳定。请重新加载页面后再试。
        </p>
        <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          重新加载
        </Button>
      </div>
    )
  }
}
