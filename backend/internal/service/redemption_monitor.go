package service

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/new-api-tools/backend/internal/cache"
	"github.com/new-api-tools/backend/internal/database"
	"github.com/new-api-tools/backend/internal/logger"
)

// ============================================================================
// 兑换码兑换监控（审计）
//
// 数据源：NewAPI 的 redemptions 表。上游 model.Redeem 兑换成功时会写入
// redeemed_time / used_user_id（status 置为已使用），本服务只读这些字段，
// 按滑动窗口检测「短时间内大量兑换」并通过 webhook 推送告警。
// redemptions 表规模很小（万级），一次拉取回看窗口内的已兑换记录在内存聚合，
// 无需方言相关的 SQL，三库通用。
// ============================================================================

const (
	redemptionMonitorConfigKey   = "redemption_monitor:config"
	redemptionMonitorAlertsKey   = "redemption_monitor:alerts"
	redemptionMonitorStatusKey   = "redemption_monitor:status"
	redemptionMonitorDedupPrefix = "redemption_monitor:dedup:"

	redemptionMonitorMaxAlerts     = 500
	redemptionMonitorMaxRows       = 50000
	redemptionMonitorSampleLimit   = 10
	redemptionMonitorMaxWindowMins = 7 * 24 * 60
	quotaPerUSD                    = 500000.0
)

// 告警规则标识
const (
	RuleUserBurst   = "user_burst"   // 单用户短时间兑换数量过多
	RuleUserQuota   = "user_quota"   // 单用户短时间兑换额度过高
	RuleGlobalBurst = "global_burst" // 全站短时间兑换数量突增
	RuleBatchBurst  = "batch_burst"  // 同一批次（同名兑换码）短时间被集中兑换，疑似泄露
)

var redemptionRuleLabels = map[string]string{
	RuleUserBurst:   "单用户高频兑换",
	RuleUserQuota:   "单用户大额兑换",
	RuleGlobalBurst: "全站兑换突增",
	RuleBatchBurst:  "批次集中兑换",
}

// RedemptionRuleConfig 单条规则配置
type RedemptionRuleConfig struct {
	Enabled       bool    `json:"enabled"`
	WindowMinutes int     `json:"window_minutes"`
	MaxCount      int     `json:"max_count"`     // 窗口内兑换次数阈值（>= 触发）
	MaxQuotaUSD   float64 `json:"max_quota_usd"` // 仅 user_quota 使用：窗口内兑换额度阈值（美元）
}

// RedemptionWebhookConfig 单个推送渠道配置
//
// 各类型字段含义：
//   - generic/wecom/dingtalk/feishu/discord：URL 为 webhook 地址，Secret 为可选签名密钥
//   - telegram：Secret 为 Bot Token（必填），ChatID 为目标会话（必填），
//     URL 为可选的 API 地址（默认 https://api.telegram.org，可填反向代理）
type RedemptionWebhookConfig struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Enabled   bool   `json:"enabled"`
	Type      string `json:"type"`
	URL       string `json:"url"`
	Secret    string `json:"secret,omitempty"`
	ChatID    string `json:"chat_id,omitempty"`
	HasSecret bool   `json:"has_secret,omitempty"` // 仅返回前端时填充，不落库
}

// RedemptionMonitorConfig 监控总配置
type RedemptionMonitorConfig struct {
	Enabled             bool                      `json:"enabled"`
	ScanIntervalSeconds int                       `json:"scan_interval_seconds"`
	CooldownMinutes     int                       `json:"cooldown_minutes"`
	WhitelistUserIDs    []int64                   `json:"whitelist_user_ids"`
	UserBurst           RedemptionRuleConfig      `json:"user_burst"`
	UserQuota           RedemptionRuleConfig      `json:"user_quota"`
	GlobalBurst         RedemptionRuleConfig      `json:"global_burst"`
	BatchBurst          RedemptionRuleConfig      `json:"batch_burst"`
	Webhooks            []RedemptionWebhookConfig `json:"webhooks"`

	// LegacyWebhook 旧版单渠道配置，读取时迁移到 Webhooks，保存时清空
	LegacyWebhook *RedemptionWebhookConfig `json:"webhook,omitempty"`
}

// DefaultRedemptionMonitorConfig 默认配置（默认关闭，开启后按此阈值检测）
func DefaultRedemptionMonitorConfig() RedemptionMonitorConfig {
	return RedemptionMonitorConfig{
		Enabled:             false,
		ScanIntervalSeconds: 60,
		CooldownMinutes:     30,
		WhitelistUserIDs:    []int64{},
		UserBurst:           RedemptionRuleConfig{Enabled: true, WindowMinutes: 10, MaxCount: 5},
		UserQuota:           RedemptionRuleConfig{Enabled: false, WindowMinutes: 60, MaxQuotaUSD: 100},
		GlobalBurst:         RedemptionRuleConfig{Enabled: true, WindowMinutes: 10, MaxCount: 50},
		BatchBurst:          RedemptionRuleConfig{Enabled: true, WindowMinutes: 10, MaxCount: 20},
		Webhooks:            []RedemptionWebhookConfig{},
	}
}

func (c *RedemptionMonitorConfig) normalize() {
	def := DefaultRedemptionMonitorConfig()
	if c.ScanIntervalSeconds < 15 {
		c.ScanIntervalSeconds = 15
	}
	if c.ScanIntervalSeconds > 3600 {
		c.ScanIntervalSeconds = 3600
	}
	if c.CooldownMinutes < 1 {
		c.CooldownMinutes = def.CooldownMinutes
	}
	if c.CooldownMinutes > 24*60 {
		c.CooldownMinutes = 24 * 60
	}
	if c.WhitelistUserIDs == nil {
		c.WhitelistUserIDs = []int64{}
	}
	normRule := func(r *RedemptionRuleConfig, d RedemptionRuleConfig) {
		if r.WindowMinutes < 1 {
			r.WindowMinutes = d.WindowMinutes
		}
		if r.WindowMinutes > redemptionMonitorMaxWindowMins {
			r.WindowMinutes = redemptionMonitorMaxWindowMins
		}
		if r.MaxCount < 1 {
			r.MaxCount = d.MaxCount
		}
		if r.MaxQuotaUSD < 0 {
			r.MaxQuotaUSD = 0
		}
	}
	normRule(&c.UserBurst, def.UserBurst)
	normRule(&c.UserQuota, def.UserQuota)
	if c.UserQuota.MaxQuotaUSD <= 0 {
		c.UserQuota.MaxQuotaUSD = def.UserQuota.MaxQuotaUSD
	}
	normRule(&c.GlobalBurst, def.GlobalBurst)
	normRule(&c.BatchBurst, def.BatchBurst)

	// 迁移旧版单渠道配置
	if c.LegacyWebhook != nil {
		if len(c.Webhooks) == 0 && (c.LegacyWebhook.URL != "" || c.LegacyWebhook.Enabled) {
			c.Webhooks = []RedemptionWebhookConfig{*c.LegacyWebhook}
		}
		c.LegacyWebhook = nil
	}
	c.Webhooks = normalizeWebhookChannels(c.Webhooks)
}

// enabledWebhooks 返回已启用的推送渠道
func (c *RedemptionMonitorConfig) enabledWebhooks() []RedemptionWebhookConfig {
	out := make([]RedemptionWebhookConfig, 0, len(c.Webhooks))
	for _, w := range c.Webhooks {
		if w.Enabled {
			out = append(out, w)
		}
	}
	return out
}

func (c *RedemptionMonitorConfig) maxWindowMinutes() int {
	m := 0
	for _, r := range []RedemptionRuleConfig{c.UserBurst, c.UserQuota, c.GlobalBurst, c.BatchBurst} {
		if r.Enabled && r.WindowMinutes > m {
			m = r.WindowMinutes
		}
	}
	return m
}

// RedemptionAlertSample 告警样本（命中窗口内的部分兑换记录）
type RedemptionAlertSample struct {
	ID           int64   `json:"id"`
	Key          string  `json:"key"` // 已脱敏
	Name         string  `json:"name"`
	QuotaUSD     float64 `json:"quota_usd"`
	RedeemedTime int64   `json:"redeemed_time"`
	UserID       int64   `json:"user_id"`
	Username     string  `json:"username"`
}

// RedemptionAlert 一条告警记录
type RedemptionAlert struct {
	ID             string                  `json:"id"`
	Rule           string                  `json:"rule"`
	RuleLabel      string                  `json:"rule_label"`
	Level          string                  `json:"level"` // warning | critical
	Title          string                  `json:"title"`
	Message        string                  `json:"message"`
	Subject        string                  `json:"subject"`
	UserID         int64                   `json:"user_id,omitempty"`
	Username       string                  `json:"username,omitempty"`
	BatchName      string                  `json:"batch_name,omitempty"`
	Count          int                     `json:"count"`
	QuotaUSD       float64                 `json:"quota_usd"`
	DistinctUsers  int                     `json:"distinct_users"`
	Threshold      string                  `json:"threshold"`
	WindowMinutes  int                     `json:"window_minutes"`
	FirstTime      int64                   `json:"first_time"`
	LastTime       int64                   `json:"last_time"`
	CreatedAt      int64                   `json:"created_at"`
	WebhookStatus  string                  `json:"webhook_status"` // sent | partial | failed | disabled
	WebhookError   string                  `json:"webhook_error,omitempty"`
	WebhookResults []WebhookDeliveryResult `json:"webhook_results,omitempty"`
	Samples        []RedemptionAlertSample `json:"samples"`
}

// RedemptionMonitorStatus 后台扫描状态
type RedemptionMonitorStatus struct {
	LastScanAt     int64  `json:"last_scan_at"`
	LastScanError  string `json:"last_scan_error"`
	LastAlertCount int    `json:"last_alert_count"`
	LastDurationMs int64  `json:"last_duration_ms"`
	ScannedRows    int    `json:"scanned_rows"`
}

// redeemEvent 一次兑换事件
type redeemEvent struct {
	ID           int64   `db:"id"`
	Key          string  `db:"code_key"`
	Name         string  `db:"name"`
	Quota        float64 `db:"quota"`
	RedeemedTime int64   `db:"redeemed_time"`
	UserID       int64   `db:"used_user_id"`
}

// RedemptionMonitorService 兑换监控服务
type RedemptionMonitorService struct {
	db *database.Manager
}

// NewRedemptionMonitorService 创建服务
func NewRedemptionMonitorService() *RedemptionMonitorService {
	return &RedemptionMonitorService{db: database.Get()}
}

// 扫描与告警列表读写串行化（后台 ticker 与手动扫描可能并发）
var redemptionMonitorMu sync.Mutex

// ---------------------------------------------------------------------------
// 配置
// ---------------------------------------------------------------------------

// LoadRedemptionMonitorConfig 读取原始配置（含 secret）
func LoadRedemptionMonitorConfig() RedemptionMonitorConfig {
	cfg := DefaultRedemptionMonitorConfig()
	var stored RedemptionMonitorConfig
	if found, err := cache.Get().GetJSON(redemptionMonitorConfigKey, &stored); err == nil && found {
		cfg = stored
	}
	cfg.normalize()
	return cfg
}

// PublicConfig 返回给前端的配置（secret / Bot Token 脱敏）
func (s *RedemptionMonitorService) PublicConfig() map[string]interface{} {
	cfg := LoadRedemptionMonitorConfig()
	channels := make([]RedemptionWebhookConfig, len(cfg.Webhooks))
	for i, w := range cfg.Webhooks {
		w.HasSecret = w.Secret != ""
		w.Secret = ""
		channels[i] = w
	}
	cfg.Webhooks = channels
	return map[string]interface{}{
		"config":        cfg,
		"defaults":      DefaultRedemptionMonitorConfig(),
		"webhook_types": webhookTypeList(),
		"status":        s.GetStatus(),
	}
}

// WebhookChannelInput 渠道保存/测试请求：Secret 为 nil 表示沿用同 ID 渠道已保存的密钥
type WebhookChannelInput struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	Enabled bool    `json:"enabled"`
	Type    string  `json:"type"`
	URL     string  `json:"url"`
	ChatID  string  `json:"chat_id"`
	Secret  *string `json:"secret"`
}

// resolve 合并已保存的密钥
func (in WebhookChannelInput) resolve(saved []RedemptionWebhookConfig) RedemptionWebhookConfig {
	w := RedemptionWebhookConfig{
		ID: in.ID, Name: in.Name, Enabled: in.Enabled, Type: in.Type, URL: in.URL, ChatID: in.ChatID,
	}
	if in.Secret != nil {
		w.Secret = *in.Secret
	} else if in.ID != "" {
		for _, s := range saved {
			if s.ID == in.ID {
				w.Secret = s.Secret
				break
			}
		}
	}
	return w
}

// RedemptionMonitorConfigUpdate 保存请求
type RedemptionMonitorConfigUpdate struct {
	RedemptionMonitorConfig
	Webhooks []WebhookChannelInput `json:"webhooks"`
}

// SaveConfig 保存配置
func (s *RedemptionMonitorService) SaveConfig(req RedemptionMonitorConfigUpdate) (RedemptionMonitorConfig, error) {
	old := LoadRedemptionMonitorConfig()
	cfg := req.RedemptionMonitorConfig
	cfg.LegacyWebhook = nil
	if len(req.Webhooks) > maxWebhookChannels {
		return cfg, fmt.Errorf("推送渠道最多 %d 个", maxWebhookChannels)
	}
	cfg.Webhooks = make([]RedemptionWebhookConfig, 0, len(req.Webhooks))
	for _, in := range req.Webhooks {
		cfg.Webhooks = append(cfg.Webhooks, in.resolve(old.Webhooks))
	}
	cfg.normalize()
	for _, w := range cfg.Webhooks {
		if !w.Enabled {
			continue
		}
		if err := validateWebhookChannel(w); err != nil {
			return cfg, fmt.Errorf("渠道「%s」: %w", w.Name, err)
		}
	}
	if err := cache.Get().Set(redemptionMonitorConfigKey, cfg, 0); err != nil {
		return cfg, fmt.Errorf("保存配置失败: %w", err)
	}
	logger.L.Business(fmt.Sprintf("兑换监控配置已更新 | enabled=%v | webhooks=%d(启用 %d)", cfg.Enabled, len(cfg.Webhooks), len(cfg.enabledWebhooks())))
	return cfg, nil
}

// GetStatus 后台扫描状态
func (s *RedemptionMonitorService) GetStatus() RedemptionMonitorStatus {
	var st RedemptionMonitorStatus
	_, _ = cache.Get().GetJSON(redemptionMonitorStatusKey, &st)
	return st
}

// ---------------------------------------------------------------------------
// 数据读取
// ---------------------------------------------------------------------------

// fetchRedeemEvents 拉取 since 之后的兑换事件（按时间升序）。
// 已软删除的兑换码同样计入：兑换已经发生，额度已到账。
func (s *RedemptionMonitorService) fetchRedeemEvents(since int64) ([]redeemEvent, error) {
	kc := keyCol(s.db.IsPG)
	q := s.db.RebindQuery(fmt.Sprintf(`SELECT id, COALESCE(%s, '') AS code_key, COALESCE(name, '') AS name,
		COALESCE(quota, 0) AS quota, redeemed_time, used_user_id
		FROM redemptions
		WHERE redeemed_time >= ? AND used_user_id > 0
		ORDER BY redeemed_time ASC, id ASC
		LIMIT %d`, kc, redemptionMonitorMaxRows))
	var events []redeemEvent
	if err := s.db.DB.Select(&events, q, since); err != nil {
		return nil, fmt.Errorf("查询兑换记录失败: %w", err)
	}
	for i := range events {
		events[i].Key = strings.TrimSpace(events[i].Key)
	}
	return events, nil
}

// lookupUsernames 批量查询用户名
func (s *RedemptionMonitorService) lookupUsernames(ids []int64) map[int64]string {
	result := make(map[int64]string, len(ids))
	if len(ids) == 0 {
		return result
	}
	const chunk = 500
	for start := 0; start < len(ids); start += chunk {
		end := start + chunk
		if end > len(ids) {
			end = len(ids)
		}
		part := ids[start:end]
		ph := make([]string, len(part))
		args := make([]interface{}, len(part))
		for i, id := range part {
			ph[i] = "?"
			args[i] = id
		}
		q := s.db.RebindQuery(fmt.Sprintf(
			`SELECT id, COALESCE(NULLIF(username, ''), COALESCE(display_name, '')) AS username FROM users WHERE id IN (%s)`,
			strings.Join(ph, ",")))
		var rows []struct {
			ID       int64  `db:"id"`
			Username string `db:"username"`
		}
		if err := s.db.DB.Select(&rows, q, args...); err != nil {
			logger.L.Warn("[兑换监控] 查询用户名失败: " + err.Error())
			continue
		}
		for _, r := range rows {
			result[r.ID] = r.Username
		}
	}
	return result
}

// ---------------------------------------------------------------------------
// 滑动窗口检测
// ---------------------------------------------------------------------------

// windowPeak 某主体在任意 W 长度窗口内的峰值
type windowPeak struct {
	Count  int
	Quota  float64
	Start  int // events 下标（含）
	End    int // events 下标（含）
	Exists bool
}

// peakByCount 找出 events（已按时间升序）中任意 windowSec 窗口内兑换次数最多的一段；
// 次数相同时取更靠后的一段（便于去重时以最新兑换时间为准）。
func peakByCount(events []redeemEvent, windowSec int64) windowPeak {
	var best windowPeak
	left := 0
	var sum float64
	for right := 0; right < len(events); right++ {
		sum += events[right].Quota
		for events[right].RedeemedTime-events[left].RedeemedTime >= windowSec {
			sum -= events[left].Quota
			left++
		}
		cnt := right - left + 1
		if !best.Exists || cnt >= best.Count {
			best = windowPeak{Count: cnt, Quota: sum, Start: left, End: right, Exists: true}
		}
	}
	return best
}

// peakByQuota 找出任意 windowSec 窗口内兑换额度最高的一段
func peakByQuota(events []redeemEvent, windowSec int64) windowPeak {
	var best windowPeak
	left := 0
	var sum float64
	for right := 0; right < len(events); right++ {
		sum += events[right].Quota
		for events[right].RedeemedTime-events[left].RedeemedTime >= windowSec {
			sum -= events[left].Quota
			left++
		}
		if !best.Exists || sum >= best.Quota {
			best = windowPeak{Count: right - left + 1, Quota: sum, Start: left, End: right, Exists: true}
		}
	}
	return best
}

// alertCandidate 检测命中但尚未经过去重的告警
type alertCandidate struct {
	rule      string
	subject   string
	userID    int64
	batchName string
	window    int
	threshold string
	critical  bool
	events    []redeemEvent // 命中窗口内的事件
}

func distinctUsers(events []redeemEvent) int {
	set := make(map[int64]struct{}, len(events))
	for _, e := range events {
		set[e.UserID] = struct{}{}
	}
	return len(set)
}

func sumQuota(events []redeemEvent) float64 {
	var s float64
	for _, e := range events {
		s += e.Quota
	}
	return s
}

// detectRedemptionAnomalies 纯函数：根据配置对事件做规则检测
func detectRedemptionAnomalies(cfg RedemptionMonitorConfig, events []redeemEvent, now int64) []alertCandidate {
	whitelist := make(map[int64]struct{}, len(cfg.WhitelistUserIDs))
	for _, id := range cfg.WhitelistUserIDs {
		whitelist[id] = struct{}{}
	}

	// 只保留各规则回看范围内的事件：窗口 * 2，保证扫描间隔内的边界突发不会漏检
	inLookback := func(e redeemEvent, windowMin int) bool {
		return e.RedeemedTime >= now-int64(windowMin)*60*2
	}

	var out []alertCandidate

	// 按用户分组（排除白名单）
	byUser := make(map[int64][]redeemEvent)
	var userOrder []int64
	for _, e := range events {
		if _, skip := whitelist[e.UserID]; skip {
			continue
		}
		if _, ok := byUser[e.UserID]; !ok {
			userOrder = append(userOrder, e.UserID)
		}
		byUser[e.UserID] = append(byUser[e.UserID], e)
	}

	filter := func(list []redeemEvent, windowMin int) []redeemEvent {
		res := make([]redeemEvent, 0, len(list))
		for _, e := range list {
			if inLookback(e, windowMin) {
				res = append(res, e)
			}
		}
		return res
	}

	if r := cfg.UserBurst; r.Enabled {
		for _, uid := range userOrder {
			list := filter(byUser[uid], r.WindowMinutes)
			p := peakByCount(list, int64(r.WindowMinutes)*60)
			if p.Exists && p.Count >= r.MaxCount {
				out = append(out, alertCandidate{
					rule: RuleUserBurst, subject: fmt.Sprintf("user:%d", uid), userID: uid,
					window: r.WindowMinutes, threshold: fmt.Sprintf("%d 分钟内 ≥ %d 次", r.WindowMinutes, r.MaxCount),
					critical: p.Count >= r.MaxCount*2, events: list[p.Start : p.End+1],
				})
			}
		}
	}

	if r := cfg.UserQuota; r.Enabled && r.MaxQuotaUSD > 0 {
		limit := r.MaxQuotaUSD * quotaPerUSD
		for _, uid := range userOrder {
			list := filter(byUser[uid], r.WindowMinutes)
			p := peakByQuota(list, int64(r.WindowMinutes)*60)
			if p.Exists && p.Quota >= limit {
				out = append(out, alertCandidate{
					rule: RuleUserQuota, subject: fmt.Sprintf("user:%d", uid), userID: uid,
					window: r.WindowMinutes, threshold: fmt.Sprintf("%d 分钟内 ≥ $%.2f", r.WindowMinutes, r.MaxQuotaUSD),
					critical: p.Quota >= limit*2, events: list[p.Start : p.End+1],
				})
			}
		}
	}

	if r := cfg.GlobalBurst; r.Enabled {
		var list []redeemEvent
		for _, e := range events {
			if _, skip := whitelist[e.UserID]; skip {
				continue
			}
			if inLookback(e, r.WindowMinutes) {
				list = append(list, e)
			}
		}
		p := peakByCount(list, int64(r.WindowMinutes)*60)
		if p.Exists && p.Count >= r.MaxCount {
			out = append(out, alertCandidate{
				rule: RuleGlobalBurst, subject: "global",
				window: r.WindowMinutes, threshold: fmt.Sprintf("%d 分钟内 ≥ %d 次", r.WindowMinutes, r.MaxCount),
				critical: p.Count >= r.MaxCount*2, events: list[p.Start : p.End+1],
			})
		}
	}

	if r := cfg.BatchBurst; r.Enabled {
		byName := make(map[string][]redeemEvent)
		var nameOrder []string
		for _, e := range events {
			if _, skip := whitelist[e.UserID]; skip {
				continue
			}
			if !inLookback(e, r.WindowMinutes) {
				continue
			}
			if _, ok := byName[e.Name]; !ok {
				nameOrder = append(nameOrder, e.Name)
			}
			byName[e.Name] = append(byName[e.Name], e)
		}
		for _, name := range nameOrder {
			list := byName[name]
			p := peakByCount(list, int64(r.WindowMinutes)*60)
			if p.Exists && p.Count >= r.MaxCount {
				out = append(out, alertCandidate{
					rule: RuleBatchBurst, subject: "batch:" + name, batchName: name,
					window: r.WindowMinutes, threshold: fmt.Sprintf("%d 分钟内 ≥ %d 次", r.WindowMinutes, r.MaxCount),
					critical: p.Count >= r.MaxCount*2, events: list[p.Start : p.End+1],
				})
			}
		}
	}

	return out
}

// dedupRecord 去重记录：同一规则+主体在冷却期内只告警一次；
// 冷却期过后也只有出现「比上次告警更新的兑换」才会再次告警。
type dedupRecord struct {
	AlertedAt int64 `json:"alerted_at"`
	LastTime  int64 `json:"last_time"`
}

func shouldAlert(rec *dedupRecord, lastTime, now int64, cooldownMin int) bool {
	if rec == nil {
		return true
	}
	if now-rec.AlertedAt < int64(cooldownMin)*60 {
		return false
	}
	return lastTime > rec.LastTime
}

// ---------------------------------------------------------------------------
// 扫描
// ---------------------------------------------------------------------------

// ScanResult 一次扫描的结果
type ScanResult struct {
	ScannedRows int               `json:"scanned_rows"`
	Matched     int               `json:"matched"`
	Alerts      []RedemptionAlert `json:"alerts"`
	DurationMs  int64             `json:"duration_ms"`
}

// RunScan 执行一次检测；force=true 时即使监控未启用也执行（手动扫描）
func (s *RedemptionMonitorService) RunScan(force bool) (*ScanResult, error) {
	redemptionMonitorMu.Lock()
	defer redemptionMonitorMu.Unlock()

	cfg := LoadRedemptionMonitorConfig()
	if !cfg.Enabled && !force {
		return &ScanResult{Alerts: []RedemptionAlert{}}, nil
	}

	started := time.Now()
	now := started.Unix()
	result := &ScanResult{Alerts: []RedemptionAlert{}}

	status := RedemptionMonitorStatus{LastScanAt: now}
	defer func() {
		status.LastDurationMs = time.Since(started).Milliseconds()
		status.ScannedRows = result.ScannedRows
		status.LastAlertCount = len(result.Alerts)
		_ = cache.Get().Set(redemptionMonitorStatusKey, status, 0)
	}()

	maxWin := cfg.maxWindowMinutes()
	if maxWin == 0 {
		return result, nil
	}

	events, err := s.fetchRedeemEvents(now - int64(maxWin)*60*2)
	if err != nil {
		status.LastScanError = err.Error()
		return nil, err
	}
	result.ScannedRows = len(events)

	candidates := detectRedemptionAnomalies(cfg, events, now)
	result.Matched = len(candidates)
	if len(candidates) == 0 {
		result.DurationMs = time.Since(started).Milliseconds()
		return result, nil
	}

	// 去重
	cm := cache.Get()
	var fresh []alertCandidate
	for _, c := range candidates {
		lastTime := c.events[len(c.events)-1].RedeemedTime
		key := redemptionMonitorDedupPrefix + c.rule + ":" + c.subject
		var rec dedupRecord
		found, _ := cm.GetJSON(key, &rec)
		var recPtr *dedupRecord
		if found {
			recPtr = &rec
		}
		if !shouldAlert(recPtr, lastTime, now, cfg.CooldownMinutes) {
			continue
		}
		ttl := time.Duration(cfg.CooldownMinutes+c.window*2) * time.Minute
		_ = cm.Set(key, dedupRecord{AlertedAt: now, LastTime: lastTime}, ttl)
		fresh = append(fresh, c)
	}
	if len(fresh) == 0 {
		result.DurationMs = time.Since(started).Milliseconds()
		return result, nil
	}

	// 用户名
	idSet := map[int64]struct{}{}
	for _, c := range fresh {
		for _, e := range c.events {
			idSet[e.UserID] = struct{}{}
		}
	}
	ids := make([]int64, 0, len(idSet))
	for id := range idSet {
		ids = append(ids, id)
	}
	names := s.lookupUsernames(ids)

	alerts := make([]RedemptionAlert, 0, len(fresh))
	for _, c := range fresh {
		alert := buildRedemptionAlert(c, names, now)
		dispatchAlertToChannels(cfg.enabledWebhooks(), &alert)
		logger.L.SecurityAlert(fmt.Sprintf("[兑换监控] %s | %s", alert.Title, alert.Message))
		alerts = append(alerts, alert)
	}

	s.appendAlertsLocked(alerts)
	result.Alerts = alerts
	result.DurationMs = time.Since(started).Milliseconds()
	return result, nil
}

func newAlertID() string {
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%d-%s", time.Now().UnixMilli(), hex.EncodeToString(b))
}

// MaskRedemptionKey 兑换码脱敏
func MaskRedemptionKey(key string) string {
	key = strings.TrimSpace(key)
	if len(key) <= 8 {
		if key == "" {
			return ""
		}
		return key[:1] + strings.Repeat("*", len(key)-1)
	}
	return key[:4] + strings.Repeat("*", 6) + key[len(key)-4:]
}

func displayUser(id int64, names map[int64]string) string {
	if n := names[id]; n != "" {
		return fmt.Sprintf("%s (#%d)", n, id)
	}
	return fmt.Sprintf("#%d", id)
}

func buildRedemptionAlert(c alertCandidate, names map[int64]string, now int64) RedemptionAlert {
	first := c.events[0].RedeemedTime
	last := c.events[len(c.events)-1].RedeemedTime
	quotaUSD := sumQuota(c.events) / quotaPerUSD
	users := distinctUsers(c.events)
	level := "warning"
	if c.critical {
		level = "critical"
	}

	alert := RedemptionAlert{
		ID:            newAlertID(),
		Rule:          c.rule,
		RuleLabel:     redemptionRuleLabels[c.rule],
		Level:         level,
		Subject:       c.subject,
		UserID:        c.userID,
		BatchName:     c.batchName,
		Count:         len(c.events),
		QuotaUSD:      quotaUSD,
		DistinctUsers: users,
		Threshold:     c.threshold,
		WindowMinutes: c.window,
		FirstTime:     first,
		LastTime:      last,
		CreatedAt:     now,
	}
	if c.userID > 0 {
		alert.Username = names[c.userID]
	}

	span := formatSpan(last - first)
	switch c.rule {
	case RuleUserBurst:
		alert.Title = fmt.Sprintf("用户 %s 短时间兑换 %d 个兑换码", displayUser(c.userID, names), alert.Count)
		alert.Message = fmt.Sprintf("%s 内兑换 %d 次，合计 $%.2f（阈值：%s）", span, alert.Count, quotaUSD, c.threshold)
	case RuleUserQuota:
		alert.Title = fmt.Sprintf("用户 %s 短时间兑换额度 $%.2f", displayUser(c.userID, names), quotaUSD)
		alert.Message = fmt.Sprintf("%s 内兑换 %d 次，合计 $%.2f（阈值：%s）", span, alert.Count, quotaUSD, c.threshold)
	case RuleGlobalBurst:
		alert.Title = fmt.Sprintf("全站兑换突增：%d 次 / %d 人", alert.Count, users)
		alert.Message = fmt.Sprintf("%s 内全站兑换 %d 次，涉及 %d 个用户，合计 $%.2f（阈值：%s）", span, alert.Count, users, quotaUSD, c.threshold)
	case RuleBatchBurst:
		name := c.batchName
		if name == "" {
			name = "(未命名)"
		}
		alert.Title = fmt.Sprintf("批次「%s」被集中兑换 %d 个", name, alert.Count)
		alert.Message = fmt.Sprintf("%s 内该批次被兑换 %d 次，涉及 %d 个用户，合计 $%.2f，疑似兑换码泄露（阈值：%s）", span, alert.Count, users, quotaUSD, c.threshold)
	}

	// 样本：取最近的若干条
	samples := make([]RedemptionAlertSample, 0, redemptionMonitorSampleLimit)
	for i := len(c.events) - 1; i >= 0 && len(samples) < redemptionMonitorSampleLimit; i-- {
		e := c.events[i]
		samples = append(samples, RedemptionAlertSample{
			ID:           e.ID,
			Key:          MaskRedemptionKey(e.Key),
			Name:         e.Name,
			QuotaUSD:     e.Quota / quotaPerUSD,
			RedeemedTime: e.RedeemedTime,
			UserID:       e.UserID,
			Username:     names[e.UserID],
		})
	}
	alert.Samples = samples
	return alert
}

func formatSpan(sec int64) string {
	if sec < 60 {
		if sec < 1 {
			sec = 1
		}
		return fmt.Sprintf("%d 秒", sec)
	}
	if sec < 3600 {
		return fmt.Sprintf("%d 分 %d 秒", sec/60, sec%60)
	}
	return fmt.Sprintf("%d 小时 %d 分", sec/3600, (sec%3600)/60)
}

// ---------------------------------------------------------------------------
// 告警记录
// ---------------------------------------------------------------------------

func (s *RedemptionMonitorService) loadAlertsLocked() []RedemptionAlert {
	var alerts []RedemptionAlert
	_, _ = cache.Get().GetJSON(redemptionMonitorAlertsKey, &alerts)
	return alerts
}

func (s *RedemptionMonitorService) appendAlertsLocked(newAlerts []RedemptionAlert) {
	existing := s.loadAlertsLocked()
	// 新告警在前
	sort.SliceStable(newAlerts, func(i, j int) bool { return newAlerts[i].LastTime > newAlerts[j].LastTime })
	merged := append(append([]RedemptionAlert{}, newAlerts...), existing...)
	if len(merged) > redemptionMonitorMaxAlerts {
		merged = merged[:redemptionMonitorMaxAlerts]
	}
	_ = cache.Get().Set(redemptionMonitorAlertsKey, merged, 0)
}

// ListAlerts 分页查询告警
func (s *RedemptionMonitorService) ListAlerts(limit, offset int, rule, level string) map[string]interface{} {
	redemptionMonitorMu.Lock()
	all := s.loadAlertsLocked()
	redemptionMonitorMu.Unlock()

	if limit < 1 || limit > 200 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	filtered := make([]RedemptionAlert, 0, len(all))
	var last24h int
	cutoff := time.Now().Unix() - 86400
	for _, a := range all {
		if a.CreatedAt >= cutoff {
			last24h++
		}
		if rule != "" && a.Rule != rule {
			continue
		}
		if level != "" && a.Level != level {
			continue
		}
		filtered = append(filtered, a)
	}
	total := len(filtered)
	start, end := offset, offset+limit
	if start > total {
		start = total
	}
	if end > total {
		end = total
	}
	return map[string]interface{}{
		"items":     filtered[start:end],
		"total":     total,
		"limit":     limit,
		"offset":    offset,
		"last_24h":  last24h,
		"all_count": len(all),
	}
}

// ClearAlerts 清空告警与去重状态
func (s *RedemptionMonitorService) ClearAlerts() {
	redemptionMonitorMu.Lock()
	defer redemptionMonitorMu.Unlock()
	cm := cache.Get()
	_ = cm.Set(redemptionMonitorAlertsKey, []RedemptionAlert{}, 0)
	_, _ = cm.DeleteByPrefix(redemptionMonitorDedupPrefix)
	cm.DeleteLocal(redemptionMonitorDedupPrefix)
}

// ---------------------------------------------------------------------------
// 实时概览
// ---------------------------------------------------------------------------

// RedemptionTopUser 窗口内兑换排行
type RedemptionTopUser struct {
	UserID    int64   `json:"user_id"`
	Username  string  `json:"username"`
	Count     int     `json:"count"`
	QuotaUSD  float64 `json:"quota_usd"`
	FirstTime int64   `json:"first_time"`
	LastTime  int64   `json:"last_time"`
	Batches   int     `json:"batches"`
	PeakCount int     `json:"peak_count"` // 用户规则窗口内的峰值次数
	Flagged   bool    `json:"flagged"`    // 峰值已达到单用户阈值
}

// RedemptionTopBatch 窗口内批次排行
type RedemptionTopBatch struct {
	Name     string  `json:"name"`
	Count    int     `json:"count"`
	Users    int     `json:"users"`
	QuotaUSD float64 `json:"quota_usd"`
	LastTime int64   `json:"last_time"`
}

// RedemptionTrendPoint 趋势点
type RedemptionTrendPoint struct {
	Ts       int64   `json:"ts"`
	Count    int     `json:"count"`
	Users    int     `json:"users"`
	QuotaUSD float64 `json:"quota_usd"`
}

// RedemptionRecentItem 最近兑换流水
type RedemptionRecentItem struct {
	ID           int64   `json:"id"`
	Key          string  `json:"key"`
	Name         string  `json:"name"`
	QuotaUSD     float64 `json:"quota_usd"`
	RedeemedTime int64   `json:"redeemed_time"`
	UserID       int64   `json:"user_id"`
	Username     string  `json:"username"`
}

// GetOverview 返回最近 minutes 分钟的兑换概览
func (s *RedemptionMonitorService) GetOverview(minutes int) (map[string]interface{}, error) {
	if minutes < 5 {
		minutes = 5
	}
	if minutes > redemptionMonitorMaxWindowMins {
		minutes = redemptionMonitorMaxWindowMins
	}
	cfg := LoadRedemptionMonitorConfig()
	now := time.Now().Unix()
	since := now - int64(minutes)*60

	events, err := s.fetchRedeemEvents(since)
	if err != nil {
		return nil, err
	}

	// 桶大小
	bucket := int64(60)
	switch {
	case minutes > 3*24*60:
		bucket = 6 * 3600
	case minutes > 24*60:
		bucket = 3600
	case minutes > 6*60:
		bucket = 30 * 60
	case minutes > 2*60:
		bucket = 5 * 60
	case minutes > 60:
		bucket = 2 * 60
	}
	startBucket := (since / bucket) * bucket
	nBuckets := int((now-startBucket)/bucket) + 1
	trend := make([]RedemptionTrendPoint, nBuckets)
	trendUsers := make([]map[int64]struct{}, nBuckets)
	for i := range trend {
		trend[i].Ts = startBucket + int64(i)*bucket
		trendUsers[i] = map[int64]struct{}{}
	}

	byUser := map[int64][]redeemEvent{}
	byBatch := map[string]*RedemptionTopBatch{}
	batchUsers := map[string]map[int64]struct{}{}
	userBatches := map[int64]map[string]struct{}{}
	var totalQuota float64
	for _, e := range events {
		totalQuota += e.Quota
		idx := int((e.RedeemedTime - startBucket) / bucket)
		if idx >= 0 && idx < nBuckets {
			trend[idx].Count++
			trend[idx].QuotaUSD += e.Quota / quotaPerUSD
			trendUsers[idx][e.UserID] = struct{}{}
		}
		byUser[e.UserID] = append(byUser[e.UserID], e)
		if userBatches[e.UserID] == nil {
			userBatches[e.UserID] = map[string]struct{}{}
		}
		userBatches[e.UserID][e.Name] = struct{}{}

		b := byBatch[e.Name]
		if b == nil {
			b = &RedemptionTopBatch{Name: e.Name}
			byBatch[e.Name] = b
			batchUsers[e.Name] = map[int64]struct{}{}
		}
		b.Count++
		b.QuotaUSD += e.Quota / quotaPerUSD
		if e.RedeemedTime > b.LastTime {
			b.LastTime = e.RedeemedTime
		}
		batchUsers[e.Name][e.UserID] = struct{}{}
	}
	for i := range trend {
		trend[i].Users = len(trendUsers[i])
	}

	userWin := int64(cfg.UserBurst.WindowMinutes) * 60
	topUsers := make([]RedemptionTopUser, 0, len(byUser))
	for uid, list := range byUser {
		p := peakByCount(list, userWin)
		topUsers = append(topUsers, RedemptionTopUser{
			UserID:    uid,
			Count:     len(list),
			QuotaUSD:  sumQuota(list) / quotaPerUSD,
			FirstTime: list[0].RedeemedTime,
			LastTime:  list[len(list)-1].RedeemedTime,
			Batches:   len(userBatches[uid]),
			PeakCount: p.Count,
			Flagged:   p.Count >= cfg.UserBurst.MaxCount,
		})
	}
	sort.Slice(topUsers, func(i, j int) bool {
		if topUsers[i].Count != topUsers[j].Count {
			return topUsers[i].Count > topUsers[j].Count
		}
		return topUsers[i].LastTime > topUsers[j].LastTime
	})
	if len(topUsers) > 20 {
		topUsers = topUsers[:20]
	}

	topBatches := make([]RedemptionTopBatch, 0, len(byBatch))
	for name, b := range byBatch {
		b.Users = len(batchUsers[name])
		topBatches = append(topBatches, *b)
	}
	sort.Slice(topBatches, func(i, j int) bool {
		if topBatches[i].Count != topBatches[j].Count {
			return topBatches[i].Count > topBatches[j].Count
		}
		return topBatches[i].LastTime > topBatches[j].LastTime
	})
	if len(topBatches) > 10 {
		topBatches = topBatches[:10]
	}

	// 最近流水
	recentEvents := make([]redeemEvent, 0, 20)
	for i := len(events) - 1; i >= 0 && len(recentEvents) < 20; i-- {
		recentEvents = append(recentEvents, events[i])
	}

	// 用户名
	idSet := map[int64]struct{}{}
	for _, u := range topUsers {
		idSet[u.UserID] = struct{}{}
	}
	for _, e := range recentEvents {
		idSet[e.UserID] = struct{}{}
	}
	ids := make([]int64, 0, len(idSet))
	for id := range idSet {
		ids = append(ids, id)
	}
	names := s.lookupUsernames(ids)
	for i := range topUsers {
		topUsers[i].Username = names[topUsers[i].UserID]
	}
	recent := make([]RedemptionRecentItem, 0, len(recentEvents))
	for _, e := range recentEvents {
		recent = append(recent, RedemptionRecentItem{
			ID:           e.ID,
			Key:          MaskRedemptionKey(e.Key),
			Name:         e.Name,
			QuotaUSD:     e.Quota / quotaPerUSD,
			RedeemedTime: e.RedeemedTime,
			UserID:       e.UserID,
			Username:     names[e.UserID],
		})
	}

	return map[string]interface{}{
		"window_minutes":   minutes,
		"bucket_seconds":   bucket,
		"total_count":      len(events),
		"total_quota_usd":  totalQuota / quotaPerUSD,
		"distinct_users":   len(byUser),
		"distinct_batches": len(byBatch),
		"truncated":        len(events) >= redemptionMonitorMaxRows,
		"trend":            trend,
		"top_users":        topUsers,
		"top_batches":      topBatches,
		"recent":           recent,
		"user_rule_window": cfg.UserBurst.WindowMinutes,
		"user_rule_max":    cfg.UserBurst.MaxCount,
		"monitor_enabled":  cfg.Enabled,
		"webhook_enabled":  len(cfg.enabledWebhooks()) > 0,
		"webhook_channels": len(cfg.enabledWebhooks()),
		"status":           s.GetStatus(),
		"generated_at":     now,
	}, nil
}

// ---------------------------------------------------------------------------
// 后台任务
// ---------------------------------------------------------------------------

// StartRedemptionMonitorLoop 后台定时扫描（按配置的间隔，配置改动无需重启）
func StartRedemptionMonitorLoop(stop <-chan struct{}) {
	defer func() {
		if r := recover(); r != nil {
			logger.L.Error(fmt.Sprintf("[兑换监控] 后台任务 panic: %v", r))
		}
	}()

	select {
	case <-time.After(20 * time.Second):
	case <-stop:
		return
	}
	logger.L.System("[兑换监控] 后台扫描任务已启动")

	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	var lastRun time.Time
	svc := NewRedemptionMonitorService()

	for {
		cfg := LoadRedemptionMonitorConfig()
		if cfg.Enabled && time.Since(lastRun) >= time.Duration(cfg.ScanIntervalSeconds)*time.Second {
			lastRun = time.Now()
			func() {
				defer func() {
					if r := recover(); r != nil {
						logger.L.Error(fmt.Sprintf("[兑换监控] 扫描 panic: %v", r))
					}
				}()
				res, err := svc.RunScan(false)
				if err != nil {
					logger.L.Warn("[兑换监控] 扫描失败: " + err.Error())
					return
				}
				if len(res.Alerts) > 0 {
					logger.L.Security(fmt.Sprintf("[兑换监控] 本轮产生 %d 条告警", len(res.Alerts)))
				}
			}()
		}

		select {
		case <-ticker.C:
		case <-stop:
			logger.L.System("[兑换监控] 后台扫描任务已停止")
			return
		}
	}
}
