import { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from './Toast'
import { GeneratorForm, GenerateFormData } from './GeneratorForm'
import { ResultModal, GenerateResult } from './ResultModal'
import { addHistoryItem, HistoryItem } from './History'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card'
import { PageHeader } from './ui/page-shell'
import { Sparkles, ShieldCheck, Database, Clock } from 'lucide-react'

interface ApiResponse {
  success: boolean
  message: string
  data?: {
    keys: string[]
    count: number
  }
  error?: {
    code: string
    message: string
  }
}

export function Generator() {
  const { token } = useAuth()
  const { showToast } = useToast()
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<GenerateResult | null>(null)
  const [showModal, setShowModal] = useState(false)

  const handleSubmit = async (formData: GenerateFormData) => {
    setIsLoading(true)

    try {
      const apiUrl = import.meta.env.VITE_API_URL || ''
      const requestBody: Record<string, unknown> = {
        name: formData.name,
        count: formData.count,
        key_prefix: formData.key_prefix || '',
        quota_mode: formData.quota_mode,
        expire_mode: formData.expire_mode,
      }

      if (formData.quota_mode === 'fixed') {
        requestBody.fixed_amount = formData.fixed_amount
      } else {
        requestBody.min_amount = formData.min_amount
        requestBody.max_amount = formData.max_amount
      }

      if (formData.expire_mode === 'days') {
        requestBody.expire_days = formData.expire_days
      } else if (formData.expire_mode === 'date') {
        requestBody.expire_date = new Date(formData.expire_date).toISOString()
      }

      const response = await fetch(`${apiUrl}/api/redemptions/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(requestBody),
      })

      const data: ApiResponse = await response.json()

      if (!response.ok) {
        showToast('error', data.error?.message || data.message || '生成失败')
        return
      }

      if (data.success && data.data) {
        const generateResult: GenerateResult = {
          keys: data.data.keys,
          count: data.data.count,
          name: formData.name,
        }
        setResult(generateResult)
        setShowModal(true)
        await saveToHistory(formData, data.data)
      } else {
        showToast('error', data.message || '生成失败')
      }
    } catch (error) {
      console.error('Generate error:', error)
      showToast('error', '网络错误，请检查后端服务是否运行')
    } finally {
      setIsLoading(false)
    }
  }

  const saveToHistory = async (
    formData: GenerateFormData,
    resultData: { keys: string[]; count: number }
  ) => {
    try {
      const historyItem: HistoryItem = {
        id: Date.now().toString(),
        timestamp: new Date().toISOString(),
        name: formData.name,
        count: resultData.count,
        keys: resultData.keys,
        quota_mode: formData.quota_mode,
        expire_mode: formData.expire_mode,
      }
      await addHistoryItem(historyItem)
    } catch (error) {
      console.error('Failed to save history:', error)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="批量生成兑换码"
        description="按批次名称、前缀与额度策略批量签发兑换码并直接写入 NewAPI 数据库"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Card className="lg:col-span-8">
          <CardHeader className="pb-4 border-b border-border">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-muted-foreground" />
              签发规则配置
            </CardTitle>
            <CardDescription>
              单次最多可批量签发 1,000 个兑换码，生成后支持一键复制或前往分发平台
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <GeneratorForm onSubmit={handleSubmit} isLoading={isLoading} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader className="pb-3 border-b border-border">
            <CardTitle className="text-sm font-semibold">签发规范说明</CardTitle>
            <CardDescription>额度换算口径与存储机制</CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-3.5 text-xs text-muted-foreground">
            <div className="flex items-start gap-2.5">
              <div className="h-6 w-6 rounded-md border border-border bg-muted/50 flex items-center justify-center shrink-0 mt-0.5">
                <Database className="h-3.5 w-3.5 text-foreground" />
              </div>
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">额度换算基准</p>
                <p className="leading-relaxed tabular-nums">
                  遵循 NewAPI 标准换算：<strong className="text-foreground font-mono">1 USD = 500,000 Quota</strong>。签发后立即写入 <code className="font-mono text-[11px] bg-muted px-1 py-0.5 rounded">redemptions</code> 表。
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="h-6 w-6 rounded-md border border-border bg-muted/50 flex items-center justify-center shrink-0 mt-0.5">
                <ShieldCheck className="h-3.5 w-3.5 text-foreground" />
              </div>
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">批次与前缀命名</p>
                <p className="leading-relaxed">
                  建议使用清晰的批次名称（如活动名或渠道标识），便于后续在库存列表中按名称检索或批量回收。
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <div className="h-6 w-6 rounded-md border border-border bg-muted/50 flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="h-3.5 w-3.5 text-foreground" />
              </div>
              <div className="space-y-0.5">
                <p className="font-medium text-foreground">本地历史备份</p>
                <p className="leading-relaxed">
                  每次生成的完整 Key 列表会自动保存在当前浏览器的 IndexedDB 中（最近 100 批），关闭弹窗后仍可在“生成记录”中导出。
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {showModal && result && (
        <ResultModal
          result={result}
          onClose={() => {
            setShowModal(false)
            setResult(null)
          }}
        />
      )}
    </div>
  )
}
