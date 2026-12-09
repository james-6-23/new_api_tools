import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { cn } from '../lib/utils'
import {
  DATETIME_MIN,
  DATETIME_MAX,
  sanitizeDateInput,
  validateDateTimeInput,
} from '../lib/date'

export type QuotaMode = 'fixed' | 'random'
export type ExpireMode = 'never' | 'days' | 'date'

export interface GenerateFormData {
  name: string
  count: number
  key_prefix: string
  quota_mode: QuotaMode
  fixed_amount: number
  min_amount: number
  max_amount: number
  expire_mode: ExpireMode
  expire_days: number
  expire_date: string
}

interface GeneratorFormProps {
  onSubmit: (data: GenerateFormData) => void
  isLoading: boolean
}

const defaultFormData: GenerateFormData = {
  name: '',
  count: 1,
  key_prefix: '',
  quota_mode: 'fixed',
  fixed_amount: 1,
  min_amount: 1,
  max_amount: 10,
  expire_mode: 'never',
  expire_days: 30,
  expire_date: '',
}

const COUNT_PRESETS = [1, 10, 50, 100]
const AMOUNT_PRESETS = [1, 5, 10, 50]
const EXPIRE_DAY_PRESETS = [7, 30, 90, 365]

export function GeneratorForm({ onSubmit, isLoading }: GeneratorFormProps) {
  const [formData, setFormData] = useState<GenerateFormData>(defaultFormData)
  const [errors, setErrors] = useState<Partial<Record<keyof GenerateFormData, string>>>({})

  const validateForm = (): boolean => {
    const newErrors: Partial<Record<keyof GenerateFormData, string>> = {}

    if (!formData.name.trim()) newErrors.name = '请输入兑换码名称'
    if (formData.count < 1 || formData.count > 1000) newErrors.count = '数量必须在 1-1000 之间'
    if (formData.key_prefix.length > 20) newErrors.key_prefix = '前缀最多 20 个字符'

    if (formData.quota_mode === 'fixed') {
      if (formData.fixed_amount <= 0) newErrors.fixed_amount = '固定额度必须大于 0'
    } else {
      if (formData.min_amount <= 0) newErrors.min_amount = '最小额度必须大于 0'
      if (formData.max_amount <= 0) newErrors.max_amount = '最大额度必须大于 0'
      if (formData.min_amount > formData.max_amount)
        newErrors.max_amount = '最大额度必须大于等于最小额度'
    }

    if (formData.expire_mode === 'days' && formData.expire_days < 1) {
      newErrors.expire_days = '过期天数必须大于 0'
    } else if (formData.expire_mode === 'date') {
      const dtErr = validateDateTimeInput(formData.expire_date)
      if (dtErr) newErrors.expire_date = dtErr
      else if (new Date(formData.expire_date) <= new Date())
        newErrors.expire_date = '过期日期必须在未来'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (validateForm()) onSubmit(formData)
  }

  const updateField = <K extends keyof GenerateFormData>(
    field: K,
    value: GenerateFormData[K]
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const estimatedTotalUsd =
    formData.quota_mode === 'fixed'
      ? (formData.count || 0) * (formData.fixed_amount || 0)
      : (formData.count || 0) * (((formData.min_amount || 0) + (formData.max_amount || 0)) / 2)

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* 基本信息 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-foreground">
            批次名称 <span className="text-red-500">*</span>
          </label>
          <Input
            type="text"
            value={formData.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="例如：新用户注册福利"
            className={cn(errors.name && 'border-destructive')}
          />
          {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-medium text-foreground">
              签发数量 <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-1">
              {COUNT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => updateField('count', preset)}
                  className={cn(
                    'px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors',
                    formData.count === preset
                      ? 'border-foreground/40 bg-accent text-foreground font-medium'
                      : 'border-border bg-muted/40 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <Input
            type="number"
            min={1}
            max={1000}
            value={formData.count}
            onChange={(e) => updateField('count', parseInt(e.target.value, 10) || 1)}
            className={cn('tabular-nums font-mono', errors.count && 'border-destructive')}
          />
          {errors.count && <p className="text-xs text-destructive">{errors.count}</p>}
        </div>
      </div>

      {/* 前缀 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="block text-xs font-medium text-foreground">Key 前缀（可选）</label>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {formData.key_prefix.length} / 20
          </span>
        </div>
        <Input
          type="text"
          value={formData.key_prefix}
          onChange={(e) => updateField('key_prefix', e.target.value)}
          placeholder="例如：VIP-"
          maxLength={20}
          className={cn('font-mono', errors.key_prefix && 'border-destructive')}
        />
        {errors.key_prefix && <p className="text-xs text-destructive">{errors.key_prefix}</p>}
      </div>

      {/* 额度模式 */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between">
          <label className="block text-xs font-medium text-foreground">面额分配模式</label>
          <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
            {(['fixed', 'random'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => updateField('quota_mode', mode)}
                className={cn(
                  'px-3 h-7 text-xs font-medium rounded transition-colors',
                  formData.quota_mode === mode
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {mode === 'fixed' ? '固定面额' : '随机区间'}
              </button>
            ))}
          </div>
        </div>

        {formData.quota_mode === 'fixed' ? (
          <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-muted-foreground">
                单张面额 (USD)
              </label>
              <div className="flex items-center gap-1">
                {AMOUNT_PRESETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => updateField('fixed_amount', amt)}
                    className={cn(
                      'px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors',
                      formData.fixed_amount === amt
                        ? 'border-foreground/40 bg-card text-foreground font-medium'
                        : 'border-border bg-card/50 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>
            <Input
              type="number"
              min={0.01}
              step={0.01}
              value={formData.fixed_amount}
              onChange={(e) => updateField('fixed_amount', parseFloat(e.target.value) || 0)}
              className={cn('font-mono tabular-nums', errors.fixed_amount && 'border-destructive')}
            />
            <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
              <span>约合 {((formData.fixed_amount || 0) * 500000).toLocaleString('zh-CN')} Quota / 张</span>
              <span>
                本批总面额：<strong className="text-emerald-600 dark:text-emerald-400">${estimatedTotalUsd.toFixed(2)}</strong>
              </span>
            </div>
            {errors.fixed_amount && (
              <p className="text-xs text-destructive">{errors.fixed_amount}</p>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  最小面额 (USD)
                </label>
                <Input
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={formData.min_amount}
                  onChange={(e) => updateField('min_amount', parseFloat(e.target.value) || 0)}
                  className={cn('font-mono tabular-nums', errors.min_amount && 'border-destructive')}
                />
                {errors.min_amount && (
                  <p className="text-xs text-destructive">{errors.min_amount}</p>
                )}
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  最大面额 (USD)
                </label>
                <Input
                  type="number"
                  min={0.01}
                  step={0.01}
                  value={formData.max_amount}
                  onChange={(e) => updateField('max_amount', parseFloat(e.target.value) || 0)}
                  className={cn('font-mono tabular-nums', errors.max_amount && 'border-destructive')}
                />
                {errors.max_amount && (
                  <p className="text-xs text-destructive">{errors.max_amount}</p>
                )}
              </div>
            </div>
            <div className="text-[11px] text-muted-foreground text-right tabular-nums">
              期望均值总面额：约{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                ${estimatedTotalUsd.toFixed(2)}
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* 过期模式 */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="block text-xs font-medium text-foreground">有效期策略</label>
          <div className="inline-flex items-center rounded-md border border-border bg-muted/50 p-0.5 h-8">
            {(
              [
                ['never', '永不过期'],
                ['days', '有效天数'],
                ['date', '截止时间'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => updateField('expire_mode', mode)}
                className={cn(
                  'px-2.5 h-7 text-xs font-medium rounded transition-colors',
                  formData.expire_mode === mode
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {formData.expire_mode === 'days' && (
          <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-muted-foreground">有效天数</label>
              <div className="flex items-center gap-1">
                {EXPIRE_DAY_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => updateField('expire_days', d)}
                    className={cn(
                      'px-1.5 py-0.5 text-[11px] font-mono tabular-nums rounded border transition-colors',
                      formData.expire_days === d
                        ? 'border-foreground/40 bg-card text-foreground font-medium'
                        : 'border-border bg-card/50 text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {d}天
                  </button>
                ))}
              </div>
            </div>
            <Input
              type="number"
              min={1}
              value={formData.expire_days}
              onChange={(e) => updateField('expire_days', parseInt(e.target.value, 10) || 1)}
              className={cn('font-mono tabular-nums', errors.expire_days && 'border-destructive')}
            />
            {errors.expire_days && (
              <p className="text-xs text-destructive">{errors.expire_days}</p>
            )}
          </div>
        )}

        {formData.expire_mode === 'date' && (
          <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-1.5">
            <label className="block text-xs font-medium text-muted-foreground">截止日期时间</label>
            <Input
              type="datetime-local"
              min={DATETIME_MIN}
              max={DATETIME_MAX}
              value={formData.expire_date}
              onChange={(e) => updateField('expire_date', sanitizeDateInput(e.target.value))}
              className={cn('tabular-nums', errors.expire_date && 'border-destructive')}
            />
            {errors.expire_date && (
              <p className="text-xs text-destructive">{errors.expire_date}</p>
            )}
          </div>
        )}
      </div>

      {/* 提交按钮 */}
      <div className="pt-2 border-t border-border flex items-center justify-end">
        <Button type="submit" disabled={isLoading} className="w-full sm:w-auto min-w-[160px]">
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              正在签发入库...
            </>
          ) : (
            `签发 ${formData.count || 1} 个兑换码`
          )}
        </Button>
      </div>
    </form>
  )
}
