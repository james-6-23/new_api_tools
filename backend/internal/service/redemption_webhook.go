package service

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// webhookTypes 支持的 webhook 类型
var webhookTypes = map[string]string{
	"generic":  "通用 JSON",
	"wecom":    "企业微信机器人",
	"dingtalk": "钉钉机器人",
	"feishu":   "飞书机器人",
	"discord":  "Discord",
}

var webhookHTTPClient = &http.Client{Timeout: 10 * time.Second}

func validateWebhookURL(raw string) error {
	if raw == "" {
		return fmt.Errorf("已启用 webhook 但未填写 URL")
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return fmt.Errorf("webhook URL 无效，需以 http:// 或 https:// 开头")
	}
	return nil
}

func formatAlertTime(ts int64) string {
	if ts <= 0 {
		return "-"
	}
	return time.Unix(ts, 0).In(time.Local).Format("2006-01-02 15:04:05")
}

func levelText(level string) string {
	if level == "critical" {
		return "严重"
	}
	return "警告"
}

// alertMarkdown 生成 markdown 文本（企业微信 / 钉钉）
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
			user := fmt.Sprintf("#%d", s.UserID)
			if s.Username != "" {
				user = fmt.Sprintf("%s(#%d)", s.Username, s.UserID)
			}
			fmt.Fprintf(&b, "- %s %s `%s` $%.2f\n", formatAlertTime(s.RedeemedTime)[11:], user, s.Key, s.QuotaUSD)
		}
	}
	return b.String()
}

// alertPlainText 纯文本（飞书 / Discord / 通用）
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
			user := fmt.Sprintf("#%d", s.UserID)
			if s.Username != "" {
				user = fmt.Sprintf("%s(#%d)", s.Username, s.UserID)
			}
			fmt.Fprintf(&b, "\n  · %s %s %s $%.2f", formatAlertTime(s.RedeemedTime)[11:], user, s.Key, s.QuotaUSD)
		}
	}
	return b.String()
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

// SendRedemptionWebhook 推送告警
func SendRedemptionWebhook(cfg RedemptionWebhookConfig, a *RedemptionAlert) error {
	if err := validateWebhookURL(cfg.URL); err != nil {
		return err
	}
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
		return fmt.Errorf("HTTP %d: %s", resp.StatusCode, truncateStr(string(respBody), 200))
	}
	return checkBotResponse(cfg.Type, respBody)
}

// checkBotResponse 企业微信/钉钉/飞书即使出错也返回 200，需要看 body 里的错误码
func checkBotResponse(typ string, body []byte) error {
	if typ != "wecom" && typ != "dingtalk" && typ != "feishu" {
		return nil
	}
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
	return nil
}

func truncateStr(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "…"
}

// TestRedemptionWebhook 发送一条测试告警。cfg 为空字段时回落到已保存配置。
func TestRedemptionWebhook(cfg RedemptionWebhookConfig, secret *string) error {
	saved := LoadRedemptionMonitorConfig().Webhook
	if secret != nil {
		cfg.Secret = *secret
	} else {
		cfg.Secret = saved.Secret
	}
	cfg.Type = strings.ToLower(strings.TrimSpace(cfg.Type))
	if _, ok := webhookTypes[cfg.Type]; !ok {
		cfg.Type = "generic"
	}
	cfg.URL = strings.TrimSpace(cfg.URL)
	if cfg.URL == "" {
		cfg.URL = saved.URL
	}

	now := time.Now().Unix()
	alert := &RedemptionAlert{
		ID:            "test",
		Rule:          RuleUserBurst,
		RuleLabel:     redemptionRuleLabels[RuleUserBurst] + "（测试消息）",
		Level:         "warning",
		Title:         "这是一条测试告警，收到说明 webhook 配置正确",
		Message:       "NewAPI-Tools 兑换监控 webhook 连通性测试",
		Subject:       "test",
		Count:         0,
		Threshold:     "-",
		WindowMinutes: 0,
		FirstTime:     now,
		LastTime:      now,
		CreatedAt:     now,
		Samples:       []RedemptionAlertSample{},
	}
	return SendRedemptionWebhook(cfg, alert)
}
