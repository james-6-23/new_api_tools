import { useState } from 'react'
import { useToast } from './Toast'
import { CheckCircle2, Copy, Download } from 'lucide-react'
import { Button } from './ui/button'

export interface GenerateResult {
  keys: string[]
  count: number
}

interface GeneratorResultProps {
  result: GenerateResult
  onReset: () => void
}

export function GeneratorResult({ result, onReset }: GeneratorResultProps) {
  const { showToast } = useToast()
  const [showAllKeys, setShowAllKeys] = useState(false)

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
      textArea.style.top = '-9999px'
      document.body.appendChild(textArea)
      textArea.focus()
      textArea.select()
      const successful = document.execCommand('copy')
      document.body.removeChild(textArea)
      if (successful) showToast('success', `${label}已复制到剪贴板`)
      else showToast('error', '复制失败，请手动复制')
    } catch {
      showToast('error', '复制失败，请手动复制')
    }
  }

  const copyKeys = () => copyToClipboard(result.keys.join('\n'), '兑换码')

  const downloadKeys = () => {
    const content = result.keys.join('\n')
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `redemption_keys_${new Date().toISOString().slice(0, 10)}.txt`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showToast('success', '兑换码已下载')
  }

  const displayedKeys = showAllKeys ? result.keys : result.keys.slice(0, 10)
  const hasMoreKeys = result.keys.length > 10

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 flex items-start gap-3">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
        <div>
          <h3 className="text-xs font-semibold text-foreground">签发成功</h3>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            已将 {result.count.toLocaleString('zh-CN')} 个兑换码写入数据库
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-foreground tabular-nums">
            兑换码清单 ({result.count.toLocaleString('zh-CN')} 个)
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={copyKeys} className="h-7 px-2.5 text-xs gap-1.5">
              <Copy className="w-3.5 h-3.5" />
              复制全部
            </Button>
            <Button variant="outline" size="sm" onClick={downloadKeys} className="h-7 px-2.5 text-xs gap-1.5">
              <Download className="w-3.5 h-3.5" />
              下载 TXT
            </Button>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-muted/30 divide-y divide-border/60 max-h-64 overflow-y-auto custom-scrollbar">
          {displayedKeys.map((key, index) => (
            <div
              key={index}
              className="flex items-center justify-between py-2 px-3 hover:bg-muted/60 group transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[11px] font-mono text-muted-foreground tabular-nums w-5">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <code className="text-xs font-mono text-foreground truncate select-all">{key}</code>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(key, '兑换码')}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-opacity"
                title="复制"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        {hasMoreKeys && (
          <button
            type="button"
            onClick={() => setShowAllKeys((v) => !v)}
            className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors tabular-nums"
          >
            {showAllKeys ? '收起列表' : `展开全部 ${result.keys.length.toLocaleString('zh-CN')} 个兑换码`}
          </button>
        )}
      </div>

      <div className="flex justify-end pt-3 border-t border-border">
        <Button variant="outline" size="sm" onClick={onReset}>
          继续签发
        </Button>
      </div>
    </div>
  )
}
