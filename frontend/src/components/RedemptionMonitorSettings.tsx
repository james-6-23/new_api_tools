import { useEffect, useState } from 'react'
import { Loader2, Send, Save, Settings2 } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { useToast } from './Toast'
import { cn } from '../lib/utils'

export interface RuleConfig {
  enabled: boolean
  window_minutes: number
  max_count: number
  max_quota_usd: number
}

export interface WebhookConfig {
  enabled: boolean
  type: string
  url: string
}

export interface MonitorConfig {
  enabled: boolean
  scan_interval_seconds: number
  cooldown_minutes: number
  whitelist_user_ids: number[]
  user_burst: RuleConfig
  user_quota: RuleConfig
  global_burst: RuleConfig
  batch_burst: RuleConfig
  webhook: WebhookConfig
}

const WEBHOOK_TYPES: { value: string; label: string; hint: string }[] = [
  { value: 'generic', label: '通用 JSON', hint: 'POST JSON；填写密钥后附带 X-Webhook-Signature（HMAC-SHA256）' },
  { value: 'wecom', label: '企业微信机器人', hint: '群机器人 webhook 地址，markdown 消息' },
  { value: 'dingtalk', label: '钉钉机器人', hint: '安全设置选「加签」时填写 SEC 开头的密钥' },
  { value: 'feishu', label: '飞书机器人', hint: '安全设置开启「签名校验」时填写密钥' },
  { value: 'discord', label: 'Discord', hint: '频道 Integrations → Webhooks 的地址' },
]

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
        checked ? 'bg-primary border-primary' : 'bg-muted border-border'
      )}
    >
      <span
        className={cn(
          'inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        )}
      />
    </button>
  )
}

function NumField({
  value,
  onChange,
  suffix,
  min = 1,
  step = 1,
  disabled,
}: {
  value: number
  onChange: (v: number) => void
  suffix: string
  min?: number
  step?: number
  disabled?: boolean
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Input
        type="number"
        min={min}
        step={step}
        value={Number.isFinite(value) ? value : ''}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-20 text-xs tabular-nums"
      />
      <span className="text-xs text-muted-foreground whitespace-nowrap">{suffix}</span>
    </div>
  )
}

interface RuleRowProps {
  title: string
  description: string
  rule: RuleConfig
  onChange: (r: RuleConfig) => void
  mode: 'count' | 'quota'
}

function RuleRow({ title, description, rule, onChange, mode }: RuleRowProps) {
  return (
    <div className="rounded-lg border border-border p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium">{title}</div>
          <div className="text-xs text-muted-foreground mt-0.5">{description}</div>
        </div>
        <Toggle checked={rule.enabled} onChange={(v) => onChange({ ...rule, enabled: v })} label={title} />
      </div>
      <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2', !rule.enabled && 'opacity-50')}>
        <NumField
          value={rule.window_minutes}
          onChange={(v) => onChange({ ...rule, window_minutes: v })}
          suffix="分钟内"
          disabled={!rule.enabled}
        />
        {mode === 'count' ? (
          <NumField
            value={rule.max_count}
            onChange={(v) => onChange({ ...rule, max_count: v })}
            suffix="次及以上触发"
            disabled={!rule.enabled}
          />
        ) : (
          <NumField
            value={rule.max_quota_usd}
            onChange={(v) => onChange({ ...rule, max_quota_usd: v })}
            suffix="美元及以上触发"
            min={0.01}
            step={0.01}
            disabled={!rule.enabled}
          />
        )}
      </div>
    </div>
  )
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  config: MonitorConfig | null
  hasSecret: boolean
  apiUrl: string
  getAuthHeaders: () => HeadersInit
  onSaved: () => void
}

export function RedemptionMonitorSettings({
  open,
  onOpenChange,
  config,
  hasSecret,
  apiUrl,
  getAuthHeaders,
  onSaved,
}: Props) {
  const { showToast } = useToast()
  const [draft, setDraft] = useState<MonitorConfig | null>(config)
  const [whitelistText, setWhitelistText] = useState('')
  // undefined = 保持已保存的密钥不变
  const [secret, setSecret] = useState<string | undefined>(undefined)
  const [clearSecret, setClearSecret] = useState(false)
  // 发送给后端的 secret：undefined 表示保持不变，'' 表示清除
  const secretPayload = clearSecret ? '' : secret
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    if (open && config) {
      setDraft(structuredClone(config))
      setWhitelistText((config.whitelist_user_ids || []).join(', '))
      setSecret(undefined)
      setClearSecret(false)
    }
  }, [open, config])

  if (!draft) return null

  const set = <K extends keyof MonitorConfig>(key: K, value: MonitorConfig[K]) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d))

  const parseWhitelist = (): number[] =>
    Array.from(
      new Set(
        whitelistText
          .split(/[\s,，;；]+/)
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    )

  const handleSave = async () => {
    setSaving(true)
    try {
      const body = {
        ...draft,
        whitelist_user_ids: parseWhitelist(),
        webhook: {
          ...draft.webhook,
          ...(secretPayload !== undefined ? { secret: secretPayload } : {}),
        },
      }
      const res = await fetch(`${apiUrl}/api/redemption-monitor/config`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(body),
      }).then((r) => r.json())
      if (res.success) {
        showToast('success', '监控配置已保存')
        onSaved()
        onOpenChange(false)
      } else {
        showToast('error', res.error?.message || res.message || '保存失败')
      }
    } catch {
      showToast('error', '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleTest = async () => {
    if (!draft.webhook.url.trim()) {
      showToast('error', '请先填写 webhook 地址')
      return
    }
    setTesting(true)
    try {
      const res = await fetch(`${apiUrl}/api/redemption-monitor/webhook/test`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          type: draft.webhook.type,
          url: draft.webhook.url,
          ...(secretPayload !== undefined ? { secret: secretPayload } : {}),
        }),
      }).then((r) => r.json())
      if (res.success) showToast('success', res.message || '测试消息已发送')
      else showToast('error', res.message || res.error?.message || '推送失败')
    } catch {
      showToast('error', '推送失败')
    } finally {
      setTesting(false)
    }
  }

  const typeHint = WEBHOOK_TYPES.find((t) => t.value === draft.webhook.type)?.hint

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <span className="h-7 w-7 rounded-md border border-border bg-muted flex items-center justify-center shrink-0">
              <Settings2 className="w-3.5 h-3.5" />
            </span>
            兑换监控规则
          </DialogTitle>
          <DialogDescription>
            后台按扫描间隔检测 NewAPI 兑换记录，命中规则即记录告警并推送 webhook。只读 redemptions
            表，不修改任何数据。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* 总开关 */}
          <div className="rounded-lg border border-border p-3 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">启用后台监控</div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  关闭时仍可在页面手动点「立即检测」
                </div>
              </div>
              <Toggle checked={draft.enabled} onChange={(v) => set('enabled', v)} label="启用后台监控" />
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">扫描间隔</span>
                <NumField
                  value={draft.scan_interval_seconds}
                  onChange={(v) => set('scan_interval_seconds', v)}
                  suffix="秒（≥15）"
                  min={15}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">同一对象告警冷却</span>
                <NumField
                  value={draft.cooldown_minutes}
                  onChange={(v) => set('cooldown_minutes', v)}
                  suffix="分钟"
                />
              </div>
            </div>
          </div>

          {/* 规则 */}
          <div className="grid gap-3 sm:grid-cols-2">
            <RuleRow
              title="单用户高频兑换"
              description="同一用户短时间内兑换多个兑换码"
              rule={draft.user_burst}
              onChange={(r) => set('user_burst', r)}
              mode="count"
            />
            <RuleRow
              title="单用户大额兑换"
              description="同一用户短时间内兑换额度合计过高"
              rule={draft.user_quota}
              onChange={(r) => set('user_quota', r)}
              mode="quota"
            />
            <RuleRow
              title="批次集中兑换"
              description="同名批次被集中兑换，常见于兑换码泄露被多人瓜分"
              rule={draft.batch_burst}
              onChange={(r) => set('batch_burst', r)}
              mode="count"
            />
            <RuleRow
              title="全站兑换突增"
              description="全站兑换总次数短时间异常升高"
              rule={draft.global_burst}
              onChange={(r) => set('global_burst', r)}
              mode="count"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium">白名单用户 ID</div>
            <Input
              value={whitelistText}
              onChange={(e) => setWhitelistText(e.target.value)}
              placeholder="例如 1, 23, 456（逗号或空格分隔，白名单用户的兑换不参与检测）"
              className="h-8 text-xs"
            />
          </div>

          {/* Webhook */}
          <div className="rounded-lg border border-border p-3 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">Webhook 推送</div>
                <div className="text-xs text-muted-foreground mt-0.5">命中规则时推送告警消息</div>
              </div>
              <Toggle
                checked={draft.webhook.enabled}
                onChange={(v) => set('webhook', { ...draft.webhook, enabled: v })}
                label="Webhook 推送"
              />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-[160px_1fr]">
              <Select
                value={draft.webhook.type}
                onChange={(e) => set('webhook', { ...draft.webhook, type: e.target.value })}
                className="h-8 text-xs"
              >
                {WEBHOOK_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
              <Input
                value={draft.webhook.url}
                onChange={(e) => set('webhook', { ...draft.webhook, url: e.target.value })}
                placeholder="https://..."
                className="h-8 text-xs font-mono"
              />
            </div>
            <Input
              type="password"
              autoComplete="new-password"
              value={secret ?? ''}
              onChange={(e) => {
                setClearSecret(false)
                setSecret(e.target.value === '' ? undefined : e.target.value)
              }}
              placeholder={
                clearSecret
                  ? '保存后将清除签名密钥'
                  : hasSecret
                    ? '已设置签名密钥（留空保持不变）'
                    : '签名密钥（可选）'
              }
              className="h-8 text-xs font-mono"
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-muted-foreground">{typeHint}</p>
              <div className="flex items-center gap-2 shrink-0">
                {hasSecret && secret === undefined && !clearSecret && (
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setClearSecret(true)}>
                    清除密钥
                  </Button>
                )}
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5" onClick={handleTest} disabled={testing}>
                  {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                  发送测试
                </Button>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            保存配置
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
