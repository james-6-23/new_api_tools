import { useState, useCallback, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useInspector } from '../contexts/InspectorContext'
import { useToast } from './Toast'
import { Loader2, ShieldBan, Search, ArrowLeft, AlertTriangle } from 'lucide-react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from './ui/dialog'
import { cn } from '../lib/utils'

interface LookupItem {
  input_key: string
  key_masked: string
  found: boolean
  id?: number
  name?: string
  user_id?: number
  username?: string
  status?: number
  expired_time?: number
  group?: string
  used_quota?: number
}

interface TokenBatchDisableDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
  onOpenToken?: (tokenId: number, tokenName: string) => void
  onOpenUser?: (userId: number, username: string) => void
}

export function TokenBatchDisableDialog({
  open,
  onOpenChange,
  onSuccess,
  onOpenToken,
  onOpenUser,
}: TokenBatchDisableDialogProps) {
  const { token } = useAuth()
  const { inspectToken, inspectUser } = useInspector()
  const { showToast } = useToast()

  const handleInspectToken = onOpenToken ?? ((id: number, name: string) => inspectToken(id, name))
  const handleInspectUser = onOpenUser ?? ((uid: number, uname: string) => inspectUser(uid, uname))

  const [step, setStep] = useState<'input' | 'result'>('input')
  const [rawInput, setRawInput] = useState('')
  const [looking, setLooking] = useState(false)
  const [disabling, setDisabling] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [items, setItems] = useState<LookupItem[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())

  const apiUrl = import.meta.env.VITE_API_URL || ''
  const getAuthHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  )

  const parsedKeys = useMemo(() => {
    const keys = rawInput
      .split(/[\n,;\s]+/)
      .map((k) => k.trim())
      .filter(Boolean)
    return Array.from(new Set(keys))
  }, [rawInput])

  const isExpired = (t?: number) => !!t && t > 0 && t * 1000 < Date.now()

  const disableableIds = useMemo(
    () => items.filter((i) => i.found && i.status !== 2).map((i) => i.id!),
    [items]
  )

  const resetAll = () => {
    setStep('input')
    setItems([])
    setSelected(new Set())
    setConfirming(false)
  }

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next)
    if (!next) {
      resetAll()
      setRawInput('')
    }
  }

  const handleLookup = async () => {
    if (parsedKeys.length === 0) return
    setLooking(true)
    try {
      const response = await fetch(`${apiUrl}/api/tokens/lookup`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ keys: parsedKeys }),
      })
      const data = await response.json()
      if (data.success) {
        const list: LookupItem[] = data.data.items || []
        setItems(list)
        setSelected(new Set(list.filter((i) => i.found && i.status !== 2).map((i) => i.id!)))
        setStep('result')
        if (data.data.found === 0) {
          showToast('error', '没有匹配到任何令牌，请确认 key 是否属于本站')
        }
      } else {
        showToast('error', data.message || '查询失败')
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Failed to lookup tokens:', error)
    } finally {
      setLooking(false)
    }
  }

  const handleDisable = async () => {
    if (selected.size === 0) return
    if (!confirming) {
      setConfirming(true)
      return
    }
    setDisabling(true)
    try {
      const response = await fetch(`${apiUrl}/api/tokens/batch-disable`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ ids: Array.from(selected) }),
      })
      const data = await response.json()
      if (data.success) {
        showToast('success', `已禁用 ${data.data.disabled} 个令牌`)
        setItems((prev) =>
          prev.map((i) => (i.id && selected.has(i.id) ? { ...i, status: 2 } : i))
        )
        setSelected(new Set())
        onSuccess()
      } else {
        showToast('error', data.message || '禁用失败')
      }
    } catch (error) {
      showToast('error', '网络错误，请重试')
      console.error('Failed to disable tokens:', error)
    } finally {
      setDisabling(false)
      setConfirming(false)
    }
  }

  const toggleOne = (id: number) => {
    setConfirming(false)
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    setConfirming(false)
    setSelected((prev) =>
      prev.size >= disableableIds.length ? new Set() : new Set(disableableIds)
    )
  }

  const getStatusBadge = (item: LookupItem) => {
    if (!item.found) {
      return (
        <Badge variant="outline" className="text-[11px] text-muted-foreground font-normal">
          未匹配
        </Badge>
      )
    }
    if (item.status === 2) {
      return (
        <Badge variant="secondary" className="text-[11px]">
          已禁用
        </Badge>
      )
    }
    if (isExpired(item.expired_time)) {
      return (
        <Badge variant="destructive" className="text-[11px]">
          已过期
        </Badge>
      )
    }
    if (item.status === 1) {
      return (
        <Badge variant="success" className="text-[11px]">
          启用
        </Badge>
      )
    }
    return (
      <Badge variant="secondary" className="text-[11px]">
        不可用
      </Badge>
    )
  }

  const formatQuota = (quota?: number) => `$${((quota || 0) / 500000).toFixed(2)}`

  const foundCount = items.filter((i) => i.found).length
  const missingCount = items.length - foundCount

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <span className="h-7 w-7 rounded-md border border-red-500/20 bg-red-500/10 flex items-center justify-center shrink-0">
              <ShieldBan className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
            </span>
            <span>批量禁用泄漏令牌</span>
          </DialogTitle>
          <DialogDescription>
            粘贴外泄的 API Key（支持含或不含 <code className="font-mono">sk-</code>{' '}
            前缀，按换行、逗号或空格分隔）。先检索匹配归属账户，核验无误后一键批量停用。
          </DialogDescription>
        </DialogHeader>

        {step === 'input' ? (
          <>
            <div className="space-y-2">
              <textarea
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                placeholder={'sk-...\nsk-...'}
                spellCheck={false}
                autoComplete="off"
                className="w-full h-60 rounded-lg border border-input bg-muted/20 px-3 py-2.5 text-xs font-mono leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-ring/40 focus:border-foreground/30 placeholder:text-muted-foreground/60 custom-scrollbar"
              />
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <div className="tabular-nums">
                  已解析去重{' '}
                  <strong
                    className={cn(
                      'font-semibold',
                      parsedKeys.length > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-foreground'
                    )}
                  >
                    {parsedKeys.length}
                  </strong>{' '}
                  个待查询 Key
                </div>
                {rawInput && (
                  <button
                    type="button"
                    onClick={() => setRawInput('')}
                    className="text-muted-foreground hover:text-foreground transition-colors"
                  >
                    清空输入
                  </button>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => handleOpenChange(false)}>
                取消
              </Button>
              <Button
                size="sm"
                onClick={handleLookup}
                disabled={parsedKeys.length === 0 || looking}
              >
                {looking ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5 mr-1.5" />
                )}
                查询匹配
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
              <div className="text-muted-foreground tabular-nums">
                共检索 <strong className="font-medium text-foreground">{items.length}</strong> 个
                Key，命中{' '}
                <strong className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {foundCount}
                </strong>{' '}
                个令牌
                {missingCount > 0 && (
                  <span>
                    ，
                    <strong className="font-medium text-amber-700 dark:text-amber-400">
                      {missingCount}
                    </strong>{' '}
                    个未命中
                  </span>
                )}
              </div>
              {disableableIds.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={toggleAll}
                  className="h-7 px-2 text-xs tabular-nums"
                >
                  {selected.size >= disableableIds.length
                    ? '取消全选'
                    : `全选可禁用 (${disableableIds.length})`}
                </Button>
              )}
            </div>

            <div className="max-h-[45vh] overflow-y-auto custom-scrollbar">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[38px]"></TableHead>
                    <TableHead>Key 掩码</TableHead>
                    <TableHead>名称</TableHead>
                    <TableHead>所属用户</TableHead>
                    <TableHead>分组</TableHead>
                    <TableHead className="text-right">已用额度</TableHead>
                    <TableHead>状态</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const selectable = item.found && item.status !== 2
                    const isChecked = !!item.id && selected.has(item.id)
                    return (
                      <TableRow
                        key={item.input_key}
                        data-state={isChecked ? 'selected' : undefined}
                        className={cn(
                          selectable && 'cursor-pointer',
                          !item.found && 'opacity-60'
                        )}
                        onClick={() => selectable && toggleOne(item.id!)}
                      >
                        <TableCell>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={!selectable}
                            onChange={() => selectable && toggleOne(item.id!)}
                            onClick={(e) => e.stopPropagation()}
                            className="h-4 w-4 rounded border-input accent-red-600 cursor-pointer disabled:cursor-not-allowed"
                          />
                        </TableCell>
                        <TableCell>
                          {item.found && item.id ? (
                            <button
                              type="button"
                              className="text-xs font-mono border border-border bg-muted/60 px-1.5 py-0.5 rounded hover:border-foreground/30 hover:text-foreground transition-colors"
                              title={`${item.input_key}\n点击查看令牌分析`}
                              onClick={(e) => {
                                e.stopPropagation()
                                handleInspectToken(item.id!, item.name || '')
                              }}
                            >
                              {item.key_masked}
                            </button>
                          ) : (
                            <code
                              className="text-xs font-mono border border-border bg-muted/40 px-1.5 py-0.5 rounded text-muted-foreground"
                              title={item.input_key}
                            >
                              {item.key_masked}
                            </code>
                          )}
                        </TableCell>
                        <TableCell className="text-xs max-w-[140px] truncate" title={item.name}>
                          {item.found ? item.name || '-' : '-'}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {item.found && item.user_id && item.user_id > 0 ? (
                            <button
                              type="button"
                              className="font-medium text-foreground hover:text-primary hover:underline underline-offset-4"
                              title="点击查看用户画像"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleInspectUser(
                                  item.user_id!,
                                  item.username || `用户 #${item.user_id}`
                                )
                              }}
                            >
                              {item.username || `#${item.user_id}`}
                            </button>
                          ) : item.found ? (
                            item.username || `#${item.user_id}`
                          ) : (
                            '-'
                          )}
                        </TableCell>
                        <TableCell>
                          {item.found ? (
                            <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
                              {item.group || 'default'}
                            </Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right text-xs font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                          {item.found ? formatQuota(item.used_quota) : '-'}
                        </TableCell>
                        <TableCell>{getStatusBadge(item)}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-muted-foreground">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                禁用操作直接写入数据库（<code className="font-mono">status = 2</code>
                ）。若上游 NewAPI 开启了 Redis / 内存缓存，已缓存令牌需等待 TTL 过期后彻底失效。
              </span>
            </div>

            <DialogFooter className="gap-2">
              <Button variant="outline" size="sm" onClick={resetAll} disabled={disabling}>
                <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />
                重新输入
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={handleDisable}
                disabled={selected.size === 0 || disabling}
                className="tabular-nums"
              >
                {disabling ? (
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                ) : (
                  <ShieldBan className="w-3.5 h-3.5 mr-1.5" />
                )}
                {confirming
                  ? `再次点击确认禁用 ${selected.size} 个`
                  : `禁用所选 (${selected.size})`}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
