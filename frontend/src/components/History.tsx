import { useState, useEffect, useCallback } from 'react'
import { useToast } from './Toast'
import * as db from '../services/indexedDB'
import { Clock, Copy, Download, Trash2, ChevronDown } from 'lucide-react'
import { Button } from './ui/button'
import { Badge } from './ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Skeleton } from './ui/skeleton'
import { PageHeader, EmptyState } from './ui/page-shell'
import { cn } from '../lib/utils'

export interface HistoryItem {
  id: string
  timestamp: string
  name: string
  count: number
  keys: string[]
  quota_mode: 'fixed' | 'random'
  expire_mode: 'never' | 'days' | 'date'
}

const MAX_HISTORY_ITEMS = 100

export async function addHistoryItem(item: HistoryItem): Promise<void> {
  try {
    await db.addHistoryRecord({ name: item.name, quota: 0, count: item.count, keys: item.keys })
  } catch (error) {
    console.error('Failed to add history item:', error)
  }
}

export async function clearHistory(): Promise<void> {
  await db.clearHistory()
}

export function History() {
  const { showToast } = useToast()
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [clearDialog, setClearDialog] = useState(false)

  const loadHistory = useCallback(async () => {
    try {
      setLoading(true)
      await db.initializeStorage()
      const records = await db.getHistoryRecords(MAX_HISTORY_ITEMS)
      const items: HistoryItem[] = records.map((record) => ({
        id: record.id,
        timestamp: new Date(record.timestamp).toISOString(),
        name: record.name,
        count: record.count,
        keys: record.keys,
        quota_mode: 'fixed' as const,
        expire_mode: 'never' as const,
      }))
      setHistoryItems(items)
    } catch (error) {
      console.error('Failed to load history:', error)
      showToast('error', '加载历史记录失败')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  const copyToClipboard = async (text: string, label: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text)
        showToast('success', `${label}已复制到剪贴板`)
        return
      }
      const textArea = document.createElement('textarea')
      textArea.value = text
      textArea.style.position = 'fixed'
      textArea.style.left = '-9999px'
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand('copy')
      document.body.removeChild(textArea)
      showToast('success', `${label}已复制到剪贴板`)
    } catch {
      showToast('error', '复制失败，请手动复制')
    }
  }

  const handleCopyKeys = (keys: string[]) => copyToClipboard(keys.join('\n'), '兑换码')

  const handleDownloadKeys = (item: HistoryItem) => {
    const content = item.keys.join('\n')
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${item.name}_keys_${item.timestamp.slice(0, 10)}.txt`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showToast('success', '兑换码已下载')
  }

  const handleDelete = async (id: string) => {
    try {
      await db.deleteHistoryRecord(id)
      setHistoryItems((prev) => prev.filter((item) => item.id !== id))
      showToast('success', '记录已删除')
    } catch (error) {
      console.error('Failed to delete history item:', error)
      showToast('error', '删除失败')
    }
  }

  const handleClearAll = async () => {
    try {
      await db.clearHistory()
      setHistoryItems([])
      showToast('success', '历史记录已清空')
    } catch (error) {
      console.error('Failed to clear history:', error)
      showToast('error', '清空失败')
    } finally {
      setClearDialog(false)
    }
  }

  const formatDate = (isoString: string) =>
    new Date(isoString).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  const getQuotaModeLabel = (mode: string) => (mode === 'fixed' ? '固定面额' : '随机区间')
  const getExpireModeLabel = (mode: string) =>
    mode === 'never' ? '永不过期' : mode === 'days' ? '有效天数' : '截止时间'

  return (
    <div className="space-y-4">
      <PageHeader
        title="本地生成记录"
        description={`保存在当前浏览器 IndexedDB 中的最近 ${MAX_HISTORY_ITEMS} 批签发记录，支持随时二次复制或下载`}
        actions={
          historyItems.length > 0 ? (
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setClearDialog(true)}
              className="h-8 gap-1.5 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空全部记录
            </Button>
          ) : undefined
        }
      />

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-16 w-full" />
          ))}
        </div>
      ) : historyItems.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="暂无本地生成记录"
          description="通过批量生成器签发兑换码后，完整 Key 列表将自动备份于此"
        />
      ) : (
        <div className="rounded-lg border border-border bg-card divide-y divide-border/70 overflow-hidden">
          {historyItems.map((item) => {
            const isExpanded = expandedId === item.id
            return (
              <div key={item.id} className="transition-colors">
                <div
                  className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors"
                  onClick={() => setExpandedId(isExpanded ? null : item.id)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-sm font-medium text-foreground truncate">{item.name}</h3>
                      <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                        {item.count.toLocaleString('zh-CN')} 个
                      </Badge>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" />
                        {formatDate(item.timestamp)}
                      </span>
                      <span className="text-border">·</span>
                      <span>{getQuotaModeLabel(item.quota_mode)}</span>
                      <span className="text-border">·</span>
                      <span>{getExpireModeLabel(item.expire_mode)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 ml-4 shrink-0">
                    <div className="hidden sm:flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleCopyKeys(item.keys)
                        }}
                        title="复制整批兑换码"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDownloadKeys(item)
                        }}
                        title="下载 TXT"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleDelete(item.id)
                        }}
                        title="删除此批次本地记录"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 text-muted-foreground transition-transform duration-150',
                        isExpanded && 'rotate-180'
                      )}
                    />
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 py-3.5 border-t border-border bg-muted/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-muted-foreground tabular-nums">
                        批次兑换码预览（共 {item.keys.length.toLocaleString('zh-CN')} 个）
                      </span>
                      <div className="flex gap-1.5 sm:hidden">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => handleCopyKeys(item.keys)}
                        >
                          复制全部
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => handleDownloadKeys(item)}
                        >
                          下载 TXT
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-card divide-y divide-border/60 max-h-52 overflow-y-auto custom-scrollbar">
                      {item.keys.slice(0, 20).map((key, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between py-1.5 px-3 hover:bg-muted/40 group transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="text-[11px] font-mono text-muted-foreground tabular-nums w-5 shrink-0">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <code className="text-xs font-mono text-foreground truncate select-all">
                              {key}
                            </code>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(key, '兑换码')}
                            className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground transition-opacity p-1 rounded hover:bg-accent shrink-0"
                            title="复制单个"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                      {item.keys.length > 20 && (
                        <div className="text-xs text-muted-foreground text-center py-2 bg-muted/20 tabular-nums">
                          其余 {(item.keys.length - 20).toLocaleString('zh-CN')} 个兑换码请通过“下载 TXT”或“复制全部”获取
                        </div>
                      )}
                    </div>

                    <div className="flex sm:hidden justify-end pt-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10 h-7 text-xs"
                        onClick={() => void handleDelete(item.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 mr-1" />
                        删除此记录
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <Dialog open={clearDialog} onOpenChange={setClearDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>确认清空本地记录</DialogTitle>
            <DialogDescription>
              确定要清空当前浏览器中保存的所有兑换码生成记录吗？此操作仅清除本地历史备份，不影响已写入数据库的兑换码。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setClearDialog(false)}>
              取消
            </Button>
            <Button variant="destructive" size="sm" onClick={handleClearAll}>
              确认清空
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
