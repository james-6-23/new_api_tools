import { useState, FormEvent } from 'react'
import { Loader2, AlertCircle, Eye, EyeOff, Sun, Moon, Monitor, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { useTheme, ThemeMode } from '../contexts/ThemeContext'
import { cn } from '../lib/utils'

interface LoginProps {
  onLogin: (password: string) => Promise<boolean>
}

export function Login({ onLogin }: LoginProps) {
  const { theme, setTheme } = useTheme()
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')

    if (!password.trim()) {
      setError('请输入管理访问密码')
      return
    }

    setIsLoading(true)
    try {
      const success = await onLogin(password)
      if (!success) {
        setError('访问密码不正确，请核对后重试')
      }
    } catch {
      setError('无法连接到后端服务，请稍后重试')
    } finally {
      setIsLoading(false)
    }
  }

  const themeOptions: { value: ThemeMode; icon: typeof Sun; label: string }[] = [
    { value: 'light', icon: Sun, label: '浅色' },
    { value: 'dark', icon: Moon, label: '深色' },
    { value: 'system', icon: Monitor, label: '跟随系统' },
  ]

  return (
    <div className="relative min-h-screen bg-background bg-dot-grid text-foreground flex flex-col justify-between px-4 py-6 overflow-hidden">
      {/* Ambient Aurora Light Orbs */}
      <div className="pointer-events-none absolute -top-36 left-1/2 -translate-x-1/2 h-[420px] w-[760px] rounded-full bg-gradient-to-r from-indigo-500/20 via-violet-500/15 to-sky-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -left-24 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -right-24 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />

      {/* Top Bar */}
      <div className="relative z-10 w-full max-w-6xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-xs">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-primary to-violet-600 p-1.5 shadow-[0_3px_12px_-2px_rgba(79,70,229,0.45)]">
            <img src="/tool.svg" alt="NewAPI-Tool" className="h-4 w-4 brightness-0 invert" />
          </div>
          <div>
            <span className="font-bold text-sm text-foreground">NewAPI-Tool</span>
            <span className="ml-2 rounded-md bg-primary/15 border border-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-primary dark:text-indigo-300">
              PRO
            </span>
          </div>
        </div>

        <div className="inline-flex items-center rounded-xl border border-border/85 bg-card/85 backdrop-blur-md p-0.5 h-8 shadow-sm">
          {themeOptions.map(({ value, icon: Icon, label }) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              title={label}
              className={cn(
                'inline-flex h-[26px] w-7 py-1 items-center justify-center rounded-lg transition-all',
                theme === value
                  ? 'bg-primary/15 text-primary dark:text-indigo-300'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      </div>

      {/* Center Sign-In Card */}
      <div className="relative z-10 w-full max-w-[400px] mx-auto my-auto">
        <div className="elevated-card relative rounded-2xl border border-border/90 p-7 sm:p-8 overflow-hidden">
          <div className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-500" />
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/15 blur-2xl" />

          <div className="flex flex-col items-start space-y-2.5 mb-6 relative">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary dark:text-indigo-300">
              <Sparkles className="h-3 w-3" />
              Admin Workspace
            </div>
            <h1 className="text-xl font-bold tracking-tight text-foreground pt-1">
              欢迎回到 NewAPI-Tool
            </h1>
            <p className="text-xs text-muted-foreground leading-relaxed">
              面向 NewAPI 的零侵入可观测性、风控安全与商业计费审计中台。
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 relative">
            <div className="space-y-1.5">
              <label htmlFor="password" className="text-xs font-semibold text-foreground">
                管理员访问密码
              </label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="输入访问密码..."
                  className={cn(
                    'h-10 pr-9 font-mono text-sm rounded-xl bg-background/70',
                    error && 'border-destructive focus-visible:ring-destructive/30'
                  )}
                  disabled={isLoading}
                  autoFocus
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3 py-2 text-destructive text-xs">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" disabled={isLoading} className="w-full h-10 rounded-xl gap-2 text-sm font-semibold">
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  正在验证身份...
                </>
              ) : (
                <>
                  进入控制台
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span>旁路零侵入架构 · 直连数据库实时分析</span>
        </div>
      </div>

      <div className="h-6" />
    </div>
  )
}
