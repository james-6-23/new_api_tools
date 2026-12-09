import { useEffect, useRef } from 'react'
import { useToast } from './Toast'
import { CheckCircle2, X, Copy, Download, ExternalLink } from 'lucide-react'
import { Button } from './ui/button'

export interface GenerateResult {
  keys: string[]
  count: number
  name?: string
}

interface ResultModalProps {
  result: GenerateResult
  onClose: () => void
}

export function ResultModal({ result, onClose }: ResultModalProps) {
  const { showToast } = useToast()
  const modalRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onClose])

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === modalRef.current) onClose()
  }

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

  const copyAllKeys = () => copyToClipboard(result.keys.join('\n'), '全部兑换码')

  const copyAndGoToLinuxDo = async () => {
    await copyToClipboard(result.keys.join('\n'), '全部兑换码')
    window.open('https://cdk.linux.do/dashboard', '_blank')
  }

  const downloadKeys = () => {
    const content = result.keys.join('\n')
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${result.name || 'redemption'}_keys_${new Date().toISOString().slice(0, 10)}.txt`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showToast('success', '兑换码已下载')
  }

  return (
    <div
      ref={modalRef}
      onClick={handleBackdropClick}
      className="fixed inset-0 bg-black/50 backdrop-blur-[1.5px] flex items-center justify-center z-50 p-4"
    >
      <div className="bg-card border border-border rounded-xl shadow-2xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        {/* Clean Minimalist Header */}
        <div className="px-5 py-4 border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-lg border border-emerald-500/20 bg-emerald-500/10 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-foreground">兑换码签发完成</h2>
              <p className="text-xs text-muted-foreground tabular-nums truncate mt-0.5">
                成功入库 {result.count.toLocaleString('zh-CN')} 个兑换码
                {result.name ? ` · ${result.name}` : ''}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-8 w-8 text-muted-foreground hover:text-foreground shrink-0"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Action Strip */}
        <div className="px-5 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row gap-2 shrink-0">
          <Button onClick={copyAllKeys} className="flex-1 gap-1.5" size="sm">
            <Copy className="h-3.5 w-3.5" />
            复制全部兑换码
          </Button>
          <Button
            onClick={copyAndGoToLinuxDo}
            variant="outline"
            className="flex-1 gap-1.5"
            size="sm"
          >
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
            复制并前往 LINUX DO 分发站
          </Button>
        </div>

        {/* Keys List */}
        <div className="px-5 py-4 flex-1 overflow-y-auto min-h-0 custom-scrollbar">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              Key 明细 ({result.keys.length.toLocaleString('zh-CN')})
            </span>
            <Button variant="ghost" size="sm" onClick={downloadKeys} className="h-7 px-2 text-xs gap-1">
              <Download className="h-3.5 w-3.5" />
              下载 TXT
            </Button>
          </div>

          <div className="rounded-lg border border-border bg-muted/20 divide-y divide-border/60">
            {result.keys.map((key, index) => (
              <div
                key={index}
                className="flex items-center justify-between px-3.5 py-2 hover:bg-muted/50 group transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-[11px] font-mono text-muted-foreground tabular-nums w-6 shrink-0">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <code className="text-xs font-mono text-foreground select-all truncate">
                    {key}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyToClipboard(key, '兑换码')}
                  className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-foreground p-1 rounded hover:bg-accent transition-all shrink-0"
                  title="复制单个兑换码"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-muted/20 border-t border-border flex justify-between items-center shrink-0">
          <p className="text-xs text-muted-foreground">已自动备份至浏览器本地生成记录</p>
          <Button variant="outline" size="sm" onClick={onClose}>
            关闭
          </Button>
        </div>
      </div>
    </div>
  )
}
