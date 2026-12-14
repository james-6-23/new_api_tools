import { useState } from 'react'
import { Loader2, Plus, Send, Trash2 } from 'lucide-react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Select } from './ui/select'
import { useToast } from './Toast'
import { cn } from '../lib/utils'

/** 后端返回的渠道（密钥已脱敏，仅给出 has_secret） */
export interface WebhookChannel {
  id: string
  name: string
  enabled: boolean
  type: string
  url: string
  chat_id?: string
  has_secret?: boolean
}

/** 编辑中的渠道 */
export interface ChannelDraft extends WebhookChannel {
  /** 前端列表 key（新渠道还没有后端 id） */
  localKey: string
  /** 新输入的密钥 / Bot Token；undefined 表示沿用已保存的值 */
  secret?: string
  /** 标记清除已保存的密钥 */
  clearSecret: boolean
}

interface TypeMeta {
  value: string
  label: string
  hint: string
  urlLabel: string
  urlPlaceholder: string
  urlOptional?: boolean
  /** 密钥输入框；不设置表示该类型无密钥 */
  secret?: { label: string; required?: boolean }
  chatId?: boolean
}

export const WEBHOOK_TYPE_META: TypeMeta[] = [
  {
    value: 'generic',
    label: '通用 JSON',
    hint: 'POST JSON（event / text / alert）；填写密钥后附带 X-Webhook-Signature（HMAC-SHA256）',
    urlLabel: 'Webhook 地址',
    urlPlaceholder: 'https://example.com/hook',
    secret: { label: '签名密钥（可选）' },
  },
  {
    value: 'wecom',
    label: '企业微信机器人',
    hint: '群设置 → 群机器人 → 复制 webhook 地址，以 markdown 消息推送',
    urlLabel: 'Webhook 地址',
    urlPlaceholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...',
  },
  {
    value: 'dingtalk',
    label: '钉钉机器人',
    hint: '机器人安全设置选择「加签」时填写 SEC 开头的密钥；选择关键词时需包含「兑换」',
    urlLabel: 'Webhook 地址',
    urlPlaceholder: 'https://oapi.dingtalk.com/robot/send?access_token=...',
    secret: { label: '加签密钥 SEC…（可选）' },
  },
  {
    value: 'feishu',
    label: '飞书机器人',
    hint: '自定义机器人开启「签名校验」时填写密钥',
    urlLabel: 'Webhook 地址',
    urlPlaceholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
    secret: { label: '签名校验密钥（可选）' },
  },
  {
    value: 'telegram',
    label: 'Telegram Bot',
    hint: 'Token 找 @BotFather 创建机器人获取；先把机器人拉进群/频道（频道需设为管理员），Chat ID 填数字 ID（群组/频道一般以 -100 开头）或 @频道用户名。国内服务器需配置 HTTPS_PROXY 环境变量或填写自建反代 API 地址。',
    urlLabel: 'API 地址（可选）',
    urlPlaceholder: 'https://api.telegram.org（默认，可填反向代理地址）',
    urlOptional: true,
    secret: { label: 'Bot Token', required: true },
    chatId: true,
  },
  {
    value: 'discord',
    label: 'Discord',
    hint: '频道设置 → Integrations → Webhooks → 复制 Webhook URL',
    urlLabel: 'Webhook 地址',
    urlPlaceholder: 'https://discord.com/api/webhooks/...',
  },
]

const MAX_CHANNELS = 10

export function getTypeMeta(type: string): TypeMeta {
  return WEBHOOK_TYPE_META.find((t) => t.value === type) ?? WEBHOOK_TYPE_META[0]
}

let keySeq = 0
const nextKey = () => `local_${Date.now()}_${keySeq++}`

export function toChannelDrafts(list: WebhookChannel[] | undefined): ChannelDraft[] {
  return (list ?? []).map((c) => ({ ...c, localKey: c.id || nextKey(), secret: undefined, clearSecret: false }))
}

/** 转为后端保存 / 测试请求的结构：secret 省略表示沿用已保存的值，'' 表示清除 */
export function channelPayload(c: ChannelDraft) {
  const meta = getTypeMeta(c.type)
  const secret = !meta.secret ? '' : c.clearSecret ? '' : c.secret
  return {
    id: c.id,
    name: c.name.trim(),
    enabled: c.enabled,
    type: c.type,
    url: c.url.trim(),
    chat_id: meta.chatId ? (c.chat_id ?? '').trim() : '',
    ...(secret !== undefined ? { secret } : {}),
  }
}

/** 前端预校验，返回错误信息 */
export function validateChannel(c: ChannelDraft): string | null {
  const meta = getTypeMeta(c.type)
  const name = c.name.trim() || meta.label
  if (!meta.urlOptional && !c.url.trim()) return `渠道「${name}」未填写 webhook 地址`
  if (c.url.trim() && !/^https?:\/\/\S+$/i.test(c.url.trim())) return `渠道「${name}」地址需以 http:// 或 https:// 开头`
  if (meta.secret?.required) {
    const hasValue = c.clearSecret ? false : c.secret !== undefined ? c.secret.trim() !== '' : Boolean(c.has_secret)
    if (!hasValue) return `渠道「${name}」未填写 ${meta.secret.label}`
  }
  if (meta.chatId && !(c.chat_id ?? '').trim()) return `渠道「${name}」未填写 Chat ID`
  return null
}

function MiniToggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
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

interface ChannelCardProps {
  channel: ChannelDraft
  onChange: (c: ChannelDraft) => void
  onRemove: () => void
  onTest: () => Promise<void>
}

function ChannelCard({ channel: c, onChange, onRemove, onTest }: ChannelCardProps) {
  const [testing, setTesting] = useState(false)
  const meta = getTypeMeta(c.type)
  const patch = (p: Partial<ChannelDraft>) => onChange({ ...c, ...p })

  const secretPlaceholder = meta.secret
    ? c.clearSecret
      ? `保存后将清除${meta.secret.label.replace('（可选）', '')}`
      : c.has_secret
        ? `已设置${meta.secret.label.replace('（可选）', '')}（留空保持不变）`
        : meta.secret.label
    : ''

  return (
    <div className={cn('rounded-lg border border-border p-3 space-y-2.5', !c.enabled && 'bg-muted/30')}>
      <div className="flex items-center gap-2">
        <MiniToggle checked={c.enabled} onChange={(v) => patch({ enabled: v })} label="启用该渠道" />
        <Input
          value={c.name}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder={`渠道名称（默认：${meta.label}）`}
          className="h-8 text-xs flex-1"
        />
        <Select
          value={c.type}
          onChange={(e) => patch({ type: e.target.value, clearSecret: false, secret: undefined })}
          className="h-8 w-[150px] text-xs"
        >
          {WEBHOOK_TYPE_META.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 text-muted-foreground hover:text-rose-600"
          onClick={onRemove}
          title="删除渠道"
          aria-label="删除渠道"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      {meta.secret?.required && (
        <Input
          type="password"
          autoComplete="new-password"
          value={c.secret ?? ''}
          onChange={(e) => patch({ clearSecret: false, secret: e.target.value === '' ? undefined : e.target.value })}
          placeholder={secretPlaceholder}
          className="h-8 text-xs font-mono"
        />
      )}
      {meta.chatId && (
        <Input
          value={c.chat_id ?? ''}
          onChange={(e) => patch({ chat_id: e.target.value })}
          placeholder="Chat ID，例如 -1001234567890 或 @my_channel"
          className="h-8 text-xs font-mono"
        />
      )}
      <Input
        value={c.url}
        onChange={(e) => patch({ url: e.target.value })}
        placeholder={meta.urlPlaceholder}
        aria-label={meta.urlLabel}
        className="h-8 text-xs font-mono"
      />
      {meta.secret && !meta.secret.required && (
        <Input
          type="password"
          autoComplete="new-password"
          value={c.secret ?? ''}
          onChange={(e) => patch({ clearSecret: false, secret: e.target.value === '' ? undefined : e.target.value })}
          placeholder={secretPlaceholder}
          className="h-8 text-xs font-mono"
        />
      )}

      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] text-muted-foreground leading-relaxed">{meta.hint}</p>
        <div className="flex items-center gap-1.5 shrink-0">
          {meta.secret && !meta.secret.required && c.has_secret && c.secret === undefined && !c.clearSecret && (
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => patch({ clearSecret: true })}>
              清除密钥
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1.5"
            disabled={testing}
            onClick={async () => {
              setTesting(true)
              try {
                await onTest()
              } finally {
                setTesting(false)
              }
            }}
          >
            {testing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
            发送测试
          </Button>
        </div>
      </div>
    </div>
  )
}

interface Props {
  channels: ChannelDraft[]
  onChange: (channels: ChannelDraft[]) => void
  apiUrl: string
  getAuthHeaders: () => HeadersInit
}

export function RedemptionWebhookChannels({ channels, onChange, apiUrl, getAuthHeaders }: Props) {
  const { showToast } = useToast()
  const enabledCount = channels.filter((c) => c.enabled).length

  const addChannel = () => {
    if (channels.length >= MAX_CHANNELS) {
      showToast('error', `最多添加 ${MAX_CHANNELS} 个推送渠道`)
      return
    }
    onChange([
      ...channels,
      { id: '', name: '', enabled: true, type: 'telegram', url: '', chat_id: '', localKey: nextKey(), clearSecret: false },
    ])
  }

  const testChannel = async (c: ChannelDraft) => {
    const err = validateChannel(c)
    if (err) {
      showToast('error', err)
      return
    }
    try {
      const res = await fetch(`${apiUrl}/api/redemption-monitor/webhook/test`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(channelPayload(c)),
      }).then((r) => r.json())
      if (res.success) showToast('success', `「${c.name.trim() || getTypeMeta(c.type).label}」测试消息已发送`)
      else showToast('error', res.message || res.error?.message || '推送失败')
    } catch {
      showToast('error', '推送失败')
    }
  }

  return (
    <div className="rounded-lg border border-border p-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-medium">推送渠道</div>
          <div className="text-xs text-muted-foreground mt-0.5">
            命中规则时同时推送到所有已启用的渠道
            {channels.length > 0 && `（已启用 ${enabledCount} / ${channels.length}）`}
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={addChannel}
          disabled={channels.length >= MAX_CHANNELS}
        >
          <Plus className="h-3.5 w-3.5" />
          添加渠道
        </Button>
      </div>

      {channels.length === 0 ? (
        <div className="rounded-md border border-dashed border-border py-5 text-center text-xs text-muted-foreground">
          还没有推送渠道，告警只会记录在页面里。支持企业微信、钉钉、飞书、Telegram、Discord 与通用 JSON。
        </div>
      ) : (
        <div className="space-y-2.5">
          {channels.map((c, i) => (
            <ChannelCard
              key={c.localKey}
              channel={c}
              onChange={(next) => onChange(channels.map((x, j) => (j === i ? next : x)))}
              onRemove={() => onChange(channels.filter((_, j) => j !== i))}
              onTest={() => testChannel(c)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
