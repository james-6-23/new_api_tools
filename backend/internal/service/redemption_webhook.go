package service

import (
	"bytes"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	maxWebhookChannels     = 10
	defaultTelegramAPIBase = "https://api.telegram.org"
)

// webhookTypeDefs 支持的推送渠道类型（有序）
var webhookTypeDefs = []struct {
	Value string `json:"value"`
	Label string `json:"label"`
}{
	{"generic", "通用 JSON"},
	{"wecom", "企业微信机器人"},
	{"dingtalk", "钉钉机器人"},
	{"feishu", "飞书机器人"},
	{"telegram", "Telegram Bot"},
	{"discord", "Discord"},
}

var webhookTypes = func() map[string]string {
	m := make(map[string]string, len(webhookTypeDefs))
	for _, d := range webhookTypeDefs {
		m[d.Value] = d.Label
	}
	return m
}()

func webhookTypeList() interface{} { return webhookTypeDefs }

// 走 DefaultTransport，会读取 HTTPS_PROXY / HTTP_PROXY 环境变量（国内访问 Telegram 可配代理）
var webhookHTTPClient = &http.Client{Timeout: 10 * time.Second}

// WebhookDeliveryResult 单个渠道的推送结果
type WebhookDeliveryResult struct {
	ChannelID string `json:"channel_id"`
	Name      string `json:"name"`
	Type      string `json:"type"`
	Status    string `json:"status"` // sent | failed
	Error     string `json:"error,omitempty"`
}

// ---------------------------------------------------------------------------
// 渠道配置
// ---------------------------------------------------------------------------

func newChannelID() string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return "ch_" + hex.EncodeToString(b)
}

// normalizeWebhookChannels 清洗渠道列表：补 ID / 名称、校正类型、去掉仅展示用字段
func normalizeWebhookChannels(list []RedemptionWebhookConfig) []RedemptionWebhookConfig {
	out := make([]RedemptionWebhookConfig, 0, len(list))
	seen := map[string]struct{}{}
	for _, w := range list {
		if len(out) >= maxWebhookChannels {
			break
		}
		w.Type = strings.ToLower(strings.TrimSpace(w.Type))
		if _, ok := webhookTypes[w.Type]; !ok {
			w.Type = "generic"
		}
		w.ID = strings.TrimSpace(w.ID)
		if _, dup := seen[w.ID]; w.ID == "" || dup {
			w.ID = newChannelID()
		}
		seen[w.ID] = struct{}{}
		w.Name = strings.TrimSpace(w.Name)
		if w.Name == "" {
			w.Name = webhookTypes[w.Type]
		}
		w.URL = strings.TrimSpace(w.URL)
		w.Secret = strings.TrimSpace(w.Secret)
		w.ChatID = strings.TrimSpace(w.ChatID)
		if w.Type != "telegram" {
			w.ChatID = ""
		}
		w.HasSecret = false
		out = append(out, w)
	}
	return out
}

func validateHTTPURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return fmt.Errorf("地址无效，需以 http:// 或 https:// 开头")
	}
	return nil
}

// validateWebhookChannel 校验渠道必填项
func validateWebhookChannel(w RedemptionWebhookConfig) error {
	if w.Type == "telegram" {
		if w.Secret == "" {
			return fmt.Errorf("未填写 Bot Token")
		}
		if w.ChatID == "" {
			return fmt.Errorf("未填写 Chat ID")
		}
		if w.URL != "" {
			return validateHTTPURL(w.URL)
		}
		return nil
	}
	if w.URL == "" {
		return fmt.Errorf("未填写 webhook 地址")
	}
	return validateHTTPURL(w.URL)
}

// ---------------------------------------------------------------------------
// 消息格式
// ---------------------------------------------------------------------------

func formatAlertTime(ts int64) string {
	if ts <= 0 {
		return "-"
	}
	return time.Unix(ts, 0).In(time.Local).Format("2006-01-02 15:04:05")
}

func formatAlertClock(ts int64) string {
	if ts <= 0 {
		return "-"
	}
	return time.Unix(ts, 0).In(time.Local).Format("15:04:05")
}

func levelText(level string) string {
	if level == "critical" {
		return "严重"
	}
	return "警告"
}

func sampleUser(s RedemptionAlertSample) string {
	if s.Username != "" {
		return fmt.Sprintf("%s(#%d)", s.Username, s.UserID)
	}
	return fmt.Sprintf("#%d", s.UserID)
}

// alertMarkdown 企业微信 / 钉钉 markdown
func alertMarkdown(a *RedemptionAlert) string {
	var b strings.Builder
	fmt.Fprintf(&b, "### 🚨 兑换码异常兑换告警（%s）\n", levelText(a.Level))
	fmt.Fprintf(&b, "**%s**\n\n", a.Title)
	fmt.Fprintf(&b, "> 规则：%s\n\n", a.RuleLabel)
	fmt.Fprintf(&b, "> 详情：%s\n\n", a.Message)
	fmt.Fprintf(&b, "> 时间：%s ~ %s\n\n", formatAlertTime(a.FirstTime), formatAlertTime(a.LastTime))
	if len(a.Samples) > 0 {
		b.WriteString("最近兑换：\n\n")
		for i, s := range a.Samples {
			if i >= 5 {
				break
			}
			fmt.Fprintf(&b, "- %s %s `%s` $%.2f\n", formatAlertClock(s.RedeemedTime), sampleUser(s), s.Key, s.QuotaUSD)
		}
	}
	return b.String()
}

// alertPlainText 飞书 / Discord / 通用 纯文本
func alertPlainText(a *RedemptionAlert) string {
	var b strings.Builder
	fmt.Fprintf(&b, "🚨 兑换码异常兑换告警（%s）\n", levelText(a.Level))
	fmt.Fprintf(&b, "%s\n", a.Title)
	fmt.Fprintf(&b, "规则：%s\n", a.RuleLabel)
	fmt.Fprintf(&b, "详情：%s\n", a.Message)
	fmt.Fprintf(&b, "时间：%s ~ %s", formatAlertTime(a.FirstTime), formatAlertTime(a.LastTime))
	if len(a.Samples) > 0 {
		b.WriteString("\n最近兑换：")
		for i, s := range a.Samples {
			if i >= 5 {
				break
			}
			fmt.Fprintf(&b, "\n  · %s %s %s $%.2f", formatAlertClock(s.RedeemedTime), sampleUser(s), s.Key, s.QuotaUSD)
		}
	}
	return b.String()
}

// alertTelegramHTML Telegram HTML parse_mode（所有动态内容需转义）
func alertTelegramHTML(a *RedemptionAlert) string {
	e := html.EscapeString
	var b strings.Builder
	fmt.Fprintf(&b, "🚨 <b>兑换码异常兑换告警（%s）</b>\n", levelText(a.Level))
	fmt.Fprintf(&b, "<b>%s</b>\n\n", e(a.Title))
	fmt.Fprintf(&b, "规则：%s\n", e(a.RuleLabel))
	fmt.Fprintf(&b, "详情：%s\n", e(a.Message))
	fmt.Fprintf(&b, "时间：%s ~ %s", formatAlertTime(a.FirstTime), formatAlertTime(a.LastTime))
	if len(a.Samples) > 0 {
		b.WriteString("\n\n最近兑换：")
		for i, s := range a.Samples {
			if i >= 5 {
				break
			}
			fmt.Fprintf(&b, "\n• %s %s <code>%s</code> $%.2f", formatAlertClock(s.RedeemedTime), e(sampleUser(s)), e(s.Key), s.QuotaUSD)
		}
	}
	return b.String()
}

// ---------------------------------------------------------------------------
// 请求构造与发送
// ---------------------------------------------------------------------------

func telegramEndpoint(cfg RedemptionWebhookConfig) string {
	base := cfg.URL
	if base == "" {
		base = defaultTelegramAPIBase
	}
	return strings.TrimRight(base, "/") + "/bot" + cfg.Secret + "/sendMessage"
}

// buildWebhookRequest 根据类型构造请求 URL、body 和额外 header
func buildWebhookRequest(cfg RedemptionWebhookConfig, a *RedemptionAlert, now time.Time) (string, []byte, map[string]string, error) {
	target := cfg.URL
	headers := map[string]string{}
	var payload interface{}

	switch cfg.Type {
	case "wecom":
		payload = map[string]interface{}{
			"msgtype":  "markdown",
			"markdown": map[string]string{"content": alertMarkdown(a)},
		}
	case "dingtalk":
		payload = map[string]interface{}{
			"msgtype": "markdown",
			"markdown": map[string]string{
				"title": "兑换码异常兑换告警",
				"text":  alertMarkdown(a),
			},
		}
		if cfg.Secret != "" {
			ts := strconv.FormatInt(now.UnixMilli(), 10)
			mac := hmac.New(sha256.New, []byte(cfg.Secret))
			mac.Write([]byte(ts + "\n" + cfg.Secret))
			sign := url.QueryEscape(base64.StdEncoding.EncodeToString(mac.Sum(nil)))
			sep := "?"
			if strings.Contains(target, "?") {
				sep = "&"
			}
			target = fmt.Sprintf("%s%stimestamp=%s&sign=%s", target, sep, ts, sign)
		}
	case "feishu":
		body := map[string]interface{}{
			"msg_type": "text",
			"content":  map[string]string{"text": alertPlainText(a)},
		}
		if cfg.Secret != "" {
			ts := strconv.FormatInt(now.Unix(), 10)
			mac := hmac.New(sha256.New, []byte(ts+"\n"+cfg.Secret))
			body["timestamp"] = ts
			body["sign"] = base64.StdEncoding.EncodeToString(mac.Sum(nil))
		}
		payload = body
	case "telegram":
		target = telegramEndpoint(cfg)
		payload = map[string]interface{}{
			"chat_id":                  cfg.ChatID,
			"text":                     alertTelegramHTML(a),
			"parse_mode":               "HTML",
			"disable_web_page_preview": true,
		}
	case "discord":
		text := alertPlainText(a)
		if r := []rune(text); len(r) > 1900 {
			text = string(r[:1900]) + "…"
		}
		payload = map[string]string{"content": text}
	default: // generic
		payload = map[string]interface{}{
			"event": "redemption.anomaly",
			"text":  alertPlainText(a),
			"alert": a,
		}
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return "", nil, nil, err
	}
	if cfg.Type == "generic" && cfg.Secret != "" {
		ts := strconv.FormatInt(now.Unix(), 10)
		mac := hmac.New(sha256.New, []byte(cfg.Secret))
		mac.Write([]byte(ts + "."))
		mac.Write(body)
		headers["X-Webhook-Timestamp"] = ts
		headers["X-Webhook-Signature"] = "sha256=" + hex.EncodeToString(mac.Sum(nil))
	}
	return target, body, headers, nil
}

// redactSecret 错误信息里可能带出 URL（Telegram 的 Bot Token 就在路径里），统一打码
func redactSecret(msg string, cfg RedemptionWebhookConfig) string {
	if cfg.Type == "telegram" && cfg.Secret != "" {
		msg = strings.ReplaceAll(msg, cfg.Secret, "***")
	}
	return msg
}

// SendRedemptionWebhook 向单个渠道推送告警
func SendRedemptionWebhook(cfg RedemptionWebhookConfig, a *RedemptionAlert) error {
	if err := validateWebhookChannel(cfg); err != nil {
		return err
	}
	if err := sendWebhook(cfg, a); err != nil {
		return fmt.Errorf("%s", redactSecret(err.Error(), cfg))
	}
	return nil
}

func sendWebhook(cfg RedemptionWebhookConfig, a *RedemptionAlert) error {
	target, body, headers, err := buildWebhookRequest(cfg, a, time.Now())
	if err != nil {
		return fmt.Errorf("构造请求失败: %w", err)
	}
	req, err := http.NewRequest(http.MethodPost, target, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("构造请求失败: %w", err)
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	req.Header.Set("User-Agent", "NewAPI-Tools-RedemptionMonitor/1.0")
	for k, v := range headers {
		req.Header.Set(k, v)
	}

	resp, err := webhookHTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("请求失败: %w", err)
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		if botErr := checkBotResponse(cfg.Type, respBody); botErr != nil {
			return fmt.Errorf("HTTP %d: %v", resp.StatusCode, botErr)
		}
		return fmt.Errorf("HTTP %d: %s", resp.StatusCode, truncateStr(string(respBody), 200))
	}
	return checkBotResponse(cfg.Type, respBody)
}

// checkBotResponse 企业微信/钉钉/飞书出错也返回 200，需要看 body 里的错误码；Telegram 看 ok 字段
func checkBotResponse(typ string, body []byte) error {
	switch typ {
	case "wecom", "dingtalk", "feishu":
		var r struct {
			ErrCode *int   `json:"errcode"`
			ErrMsg  string `json:"errmsg"`
			Code    *int   `json:"code"`
			Msg     string `json:"msg"`
		}
		if err := json.Unmarshal(body, &r); err != nil {
			return nil
		}
		if r.ErrCode != nil && *r.ErrCode != 0 {
			return fmt.Errorf("机器人返回错误 %d: %s", *r.ErrCode, r.ErrMsg)
		}
		if r.Code != nil && *r.Code != 0 {
			return fmt.Errorf("机器人返回错误 %d: %s", *r.Code, r.Msg)
		}
	case "telegram":
		var r struct {
			OK          *bool  `json:"ok"`
			ErrorCode   int    `json:"error_code"`
			Description string `json:"description"`
		}
		if err := json.Unmarshal(body, &r); err != nil {
			return nil
		}
		if r.OK != nil && !*r.OK {
			return fmt.Errorf("Telegram 返回错误 %d: %s", r.ErrorCode, r.Description)
		}
	}
	return nil
}

func truncateStr(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "…"
}

// dispatchAlertToChannels 并发推送到所有已启用渠道，并汇总结果写回 alert
func dispatchAlertToChannels(channels []RedemptionWebhookConfig, a *RedemptionAlert) {
	if len(channels) == 0 {
		a.WebhookStatus = "disabled"
		return
	}
	results := make([]WebhookDeliveryResult, len(channels))
	var wg sync.WaitGroup
	for i, ch := range channels {
		wg.Add(1)
		go func(i int, ch RedemptionWebhookConfig) {
			defer wg.Done()
			r := WebhookDeliveryResult{ChannelID: ch.ID, Name: ch.Name, Type: ch.Type, Status: "sent"}
			if err := SendRedemptionWebhook(ch, a); err != nil {
				r.Status = "failed"
				r.Error = err.Error()
			}
			results[i] = r
		}(i, ch)
	}
	wg.Wait()
	applyDeliveryResults(a, results)
}

// applyDeliveryResults 汇总：全部成功 sent，全部失败 failed，否则 partial
func applyDeliveryResults(a *RedemptionAlert, results []WebhookDeliveryResult) {
	a.WebhookResults = results
	var failed []string
	for _, r := range results {
		if r.Status == "failed" {
			failed = append(failed, fmt.Sprintf("%s: %s", r.Name, r.Error))
		}
	}
	switch {
	case len(failed) == 0:
		a.WebhookStatus = "sent"
	case len(failed) == len(results):
		a.WebhookStatus = "failed"
	default:
		a.WebhookStatus = "partial"
	}
	a.WebhookError = strings.Join(failed, "；")
}

// TestRedemptionWebhook 向单个渠道发送测试消息；未传 secret 时沿用同 ID 渠道已保存的密钥
func TestRedemptionWebhook(in WebhookChannelInput) error {
	saved := LoadRedemptionMonitorConfig().Webhooks
	in.Enabled = true
	chs := normalizeWebhookChannels([]RedemptionWebhookConfig{in.resolve(saved)})
	cfg := chs[0]

	now := time.Now().Unix()
	alert := &RedemptionAlert{
		ID:        "test",
		Rule:      RuleUserBurst,
		RuleLabel: redemptionRuleLabels[RuleUserBurst] + "（测试消息）",
		Level:     "warning",
		Title:     "这是一条测试告警，收到说明推送渠道配置正确",
		Message:   fmt.Sprintf("NewAPI-Tools 兑换监控推送测试（渠道：%s）", cfg.Name),
		Subject:   "test",
		Threshold: "-",
		FirstTime: now,
		LastTime:  now,
		CreatedAt: now,
		Samples:   []RedemptionAlertSample{},
	}
	return SendRedemptionWebhook(cfg, alert)
}
