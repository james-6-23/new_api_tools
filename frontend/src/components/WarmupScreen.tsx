import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { Loader2, Check, X, Server, AlertCircle, RefreshCw } from 'lucide-react'
import { Button } from './ui/button'
import { cn } from '../lib/utils'

interface WarmupStep {
  name: string
  status: 'pending' | 'done' | 'error'
  error?: string
}

interface WarmupStatus {
  status: 'pending' | 'initializing' | 'ready'
  progress: number
  message: string
  steps: WarmupStep[]
  started_at: number | null
  completed_at: number | null
}

interface WarmupScreenProps {
  onReady: () => void
}

export function WarmupScreen({ onReady }: WarmupScreenProps) {
  const { token, logout } = useAuth()
  const [status, setStatus] = useState<WarmupStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isExiting, setIsExiting] = useState(false)

  const apiUrl = import.meta.env.VITE_API_URL || ''

  useEffect(() => {
    let mounted = true

    const checkStatus = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/system/warmup-status`, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        })

        if (response.status === 401) {
          if (mounted) logout()
          return
        }

        const data = await response.json()
        if (!mounted) return

        if (data.success) {
          setStatus(data.data)
          if (data.data.status === 'ready') {
            setIsExiting(true)
            setTimeout(() => {
              if (mounted) onReady()
            }, 400)
          }
        } else {
          setError(data.message || '获取预热状态失败')
        }
      } catch {
        if (mounted) {
          setError('无法连接到服务器，请检查网络连接')
        }
      }
    }

    void checkStatus()
    const interval = setInterval(() => void checkStatus(), 1000)

    return () => {
      mounted = false
      clearInterval(interval)
    }
  }, [apiUrl, token, onReady, logout])

  const activeStepIndex = useMemo(() => {
    if (!status?.steps) return -1
    return status.steps.findIndex((s) => s.status === 'pending')
  }, [status?.steps])

  const progress = Math.min(100, Math.max(0, status?.progress ?? 0))

  return (
    <div
      className={cn(
        'min-h-screen flex items-center justify-center bg-background p-4 transition-opacity duration-300',
        isExiting ? 'opacity-0' : 'opacity-100'
      )}
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-[0_1px_3px_rgba(0,0,0,0.04)] dark:shadow-none">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-muted/50">
              {error ? (
                <AlertCircle className="w-4 h-4 text-destructive" />
              ) : (
                <Server className="w-4 h-4 text-foreground" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {error ? '系统初始化异常' : '正在准备数据工作台'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {error || status?.message || '正在校验数据库连接与索引缓存...'}
              </p>
            </div>
          </div>
          {!error && (
            <span className="font-mono text-xs font-medium tabular-nums text-muted-foreground">
              {progress}%
            </span>
          )}
        </div>

        {error ? (
          <div className="mt-6 space-y-4">
            <p className="text-xs text-muted-foreground leading-relaxed">
              初始化阶段未能与后端完成握手，请检查容器状态或数据库连接后重试。
            </p>
            <Button size="sm" onClick={() => window.location.reload()} className="w-full gap-2">
              <RefreshCw className="w-3.5 h-3.5" />
              重新连接
            </Button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-foreground transition-all duration-300 ease-out rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>

            {status?.steps && status.steps.length > 0 && (
              <div className="divide-y divide-border/60 rounded-lg border border-border bg-background/50">
                {status.steps.map((step, index) => {
                  const isActive = index === activeStepIndex
                  return (
                    <div
                      key={index}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <span
                        className={cn(
                          'truncate',
                          step.status === 'done'
                            ? 'text-foreground'
                            : isActive
                              ? 'text-foreground font-medium'
                              : 'text-muted-foreground'
                        )}
                      >
                        {step.name}
                      </span>
                      <span className="shrink-0 ml-3">
                        {step.status === 'done' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : step.status === 'error' ? (
                          <X className="w-3.5 h-3.5 text-destructive" />
                        ) : isActive ? (
                          <Loader2 className="w-3.5 h-3.5 text-foreground animate-spin" />
                        ) : (
                          <span className="inline-block w-2 h-2 rounded-full bg-border" />
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
