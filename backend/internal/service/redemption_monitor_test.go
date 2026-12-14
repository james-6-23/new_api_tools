package service

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/url"
	"strings"
	"testing"
	"time"
)

func ev(id int64, ts int64, uid int64, name string, usd float64) redeemEvent {
	return redeemEvent{ID: id, Key: "ABCDEFGHIJKLMNOP", Name: name, Quota: usd * quotaPerUSD, RedeemedTime: ts, UserID: uid}
}

func TestPeakByCountSlidingWindow(t *testing.T) {
	// 600s 窗口：t=0,100,200 三次；t=1000,1050,1100,1150 四次
	events := []redeemEvent{
		ev(1, 0, 1, "a", 1), ev(2, 100, 1, "a", 1), ev(3, 200, 1, "a", 1),
		ev(4, 1000, 1, "a", 1), ev(5, 1050, 1, "a", 1), ev(6, 1100, 1, "a", 1), ev(7, 1150, 1, "a", 1),
	}
	p := peakByCount(events, 600)
	if !p.Exists || p.Count != 4 || p.Start != 3 || p.End != 6 {
		t.Fatalf("unexpected peak: %+v", p)
	}
	// 边界：恰好相差 windowSec 的两次不算同一窗口
	p = peakByCount([]redeemEvent{ev(1, 0, 1, "a", 1), ev(2, 600, 1, "a", 1)}, 600)
	if p.Count != 1 {
		t.Fatalf("events exactly windowSec apart should not share a window, got %d", p.Count)
	}
	if peakByCount(nil, 600).Exists {
		t.Fatal("empty input should yield no peak")
	}
}

func TestPeakByQuota(t *testing.T) {
	events := []redeemEvent{ev(1, 0, 1, "a", 50), ev(2, 10, 1, "a", 1), ev(3, 20, 1, "a", 1), ev(4, 1000, 1, "a", 80), ev(5, 1010, 1, "a", 30)}
	p := peakByQuota(events, 60)
	if p.Quota != 110*quotaPerUSD || p.Start != 3 || p.End != 4 {
		t.Fatalf("unexpected quota peak: %+v", p)
	}
}

func TestDetectRedemptionAnomalies(t *testing.T) {
	now := int64(1_000_000)
	cfg := DefaultRedemptionMonitorConfig()
	cfg.UserBurst = RedemptionRuleConfig{Enabled: true, WindowMinutes: 10, MaxCount: 3}
	cfg.UserQuota = RedemptionRuleConfig{Enabled: true, WindowMinutes: 10, MaxQuotaUSD: 100}
	cfg.GlobalBurst = RedemptionRuleConfig{Enabled: true, WindowMinutes: 10, MaxCount: 6}
	cfg.BatchBurst = RedemptionRuleConfig{Enabled: true, WindowMinutes: 10, MaxCount: 4}
	cfg.WhitelistUserIDs = []int64{99}
	cfg.normalize()

	events := []redeemEvent{
		// 用户 1：3 次，触发 user_burst
		ev(1, now-300, 1, "leak", 1), ev(2, now-200, 1, "leak", 1), ev(3, now-100, 1, "leak", 1),
		// 用户 2：1 次大额，触发 user_quota
		ev(4, now-90, 2, "vip", 150),
		// 用户 3、4：各 1 次 leak 批次 → leak 批次共 5 次，触发 batch_burst
		ev(5, now-80, 3, "leak", 1), ev(6, now-70, 4, "leak", 1),
		// 白名单用户 99：大量兑换，不应计入任何规则
		ev(7, now-60, 99, "leak", 500), ev(8, now-50, 99, "leak", 500), ev(9, now-40, 99, "leak", 500), ev(10, now-30, 99, "leak", 500),
		// 很久以前（超出回看范围）的兑换不应计入
		ev(11, now-10_000, 5, "old", 1), ev(12, now-9_990, 5, "old", 1), ev(13, now-9_980, 5, "old", 1),
	}

	got := map[string]alertCandidate{}
	for _, c := range detectRedemptionAnomalies(cfg, events, now) {
		got[c.rule+"|"+c.subject] = c
	}

	if c, ok := got[RuleUserBurst+"|user:1"]; !ok || len(c.events) != 3 {
		t.Fatalf("expected user_burst for user 1, got %+v", got)
	}
	if _, ok := got[RuleUserQuota+"|user:2"]; !ok {
		t.Fatalf("expected user_quota for user 2")
	}
	if c, ok := got[RuleBatchBurst+"|batch:leak"]; !ok || len(c.events) != 5 || distinctUsers(c.events) != 3 {
		t.Fatalf("expected batch_burst for leak with 5 events / 3 users, got %+v", c)
	}
	if _, ok := got[RuleGlobalBurst+"|global"]; !ok {
		t.Fatalf("expected global_burst (6 non-whitelisted events)")
	}
	for k := range got {
		if strings.Contains(k, "user:99") || strings.Contains(k, "user:5") || strings.Contains(k, "batch:old") {
			t.Fatalf("unexpected alert %s", k)
		}
	}
}

func TestShouldAlertDedup(t *testing.T) {
	now := int64(10_000)
	if !shouldAlert(nil, now, now, 30) {
		t.Fatal("first alert should fire")
	}
	rec := &dedupRecord{AlertedAt: now - 60, LastTime: now - 70}
	if shouldAlert(rec, now, now, 30) {
		t.Fatal("within cooldown should not fire")
	}
	rec = &dedupRecord{AlertedAt: now - 3600, LastTime: now - 100}
	if shouldAlert(rec, now-100, now, 30) {
		t.Fatal("no new redemption since last alert should not fire")
	}
	if !shouldAlert(rec, now-10, now, 30) {
		t.Fatal("new redemption after cooldown should fire")
	}
}

func TestConfigNormalize(t *testing.T) {
	cfg := RedemptionMonitorConfig{ScanIntervalSeconds: 1, Webhooks: []RedemptionWebhookConfig{
		{Type: "unknown", URL: "  https://x  ", ChatID: "123", HasSecret: true},
		{ID: "dup", Type: "telegram", ChatID: " -100 "},
		{ID: "dup", Type: "WECOM"},
	}}
	cfg.normalize()
	if cfg.ScanIntervalSeconds != 15 || cfg.CooldownMinutes != 30 || cfg.UserBurst.MaxCount != 5 || cfg.UserQuota.MaxQuotaUSD != 100 {
		t.Fatalf("unexpected normalized config: %+v", cfg)
	}
	w := cfg.Webhooks
	if len(w) != 3 || w[0].Type != "generic" || w[0].URL != "https://x" || w[0].ChatID != "" || w[0].HasSecret || w[0].ID == "" || w[0].Name != "通用 JSON" {
		t.Fatalf("unexpected channel normalize: %+v", w[0])
	}
	if w[1].ChatID != "-100" || w[1].ID != "dup" || w[2].ID == "dup" || w[2].Type != "wecom" {
		t.Fatalf("unexpected channel ids/types: %+v", w)
	}
}

func TestLegacyWebhookMigration(t *testing.T) {
	var cfg RedemptionMonitorConfig
	raw := `{"enabled":true,"webhook":{"enabled":true,"type":"dingtalk","url":"https://oapi.dingtalk.com/robot/send?access_token=x","secret":"SEC1"}}`
	if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
		t.Fatal(err)
	}
	cfg.normalize()
	if cfg.LegacyWebhook != nil || len(cfg.Webhooks) != 1 {
		t.Fatalf("legacy webhook not migrated: %+v", cfg)
	}
	if w := cfg.Webhooks[0]; w.Type != "dingtalk" || w.Secret != "SEC1" || !w.Enabled || w.ID == "" {
		t.Fatalf("bad migrated channel: %+v", w)
	}
	out, _ := json.Marshal(cfg)
	if strings.Contains(string(out), `"webhook":`) {
		t.Fatalf("legacy field should not be persisted: %s", out)
	}
}

func TestConfigUpdateResolvesSecrets(t *testing.T) {
	var req RedemptionMonitorConfigUpdate
	raw := `{"enabled":true,"webhooks":[{"id":"a","type":"telegram","chat_id":"1"},{"id":"b","type":"generic","url":"https://x","secret":""},{"type":"feishu","url":"https://y","secret":"new"}]}`
	if err := json.Unmarshal([]byte(raw), &req); err != nil {
		t.Fatal(err)
	}
	if !req.Enabled || len(req.Webhooks) != 3 || req.Webhooks[0].Secret != nil {
		t.Fatalf("unexpected decode: %+v", req)
	}
	saved := []RedemptionWebhookConfig{{ID: "a", Secret: "TOKEN_A"}, {ID: "b", Secret: "OLD_B"}}
	if got := req.Webhooks[0].resolve(saved).Secret; got != "TOKEN_A" {
		t.Fatalf("omitted secret should keep saved value, got %q", got)
	}
	if got := req.Webhooks[1].resolve(saved).Secret; got != "" {
		t.Fatalf("explicit empty secret should clear, got %q", got)
	}
	if got := req.Webhooks[2].resolve(saved).Secret; got != "new" {
		t.Fatalf("new secret should be used, got %q", got)
	}
}

func TestValidateWebhookChannel(t *testing.T) {
	cases := []struct {
		w  RedemptionWebhookConfig
		ok bool
	}{
		{RedemptionWebhookConfig{Type: "generic", URL: "https://x"}, true},
		{RedemptionWebhookConfig{Type: "generic"}, false},
		{RedemptionWebhookConfig{Type: "wecom", URL: "ftp://x"}, false},
		{RedemptionWebhookConfig{Type: "telegram", Secret: "t", ChatID: "1"}, true},
		{RedemptionWebhookConfig{Type: "telegram", Secret: "t"}, false},
		{RedemptionWebhookConfig{Type: "telegram", ChatID: "1"}, false},
		{RedemptionWebhookConfig{Type: "telegram", Secret: "t", ChatID: "1", URL: "not a url"}, false},
	}
	for i, c := range cases {
		if err := validateWebhookChannel(c.w); (err == nil) != c.ok {
			t.Fatalf("case %d: want ok=%v, got err=%v", i, c.ok, err)
		}
	}
}

func TestMaskRedemptionKey(t *testing.T) {
	if got := MaskRedemptionKey("ABCDEFGHIJKLMNOP"); got != "ABCD******MNOP" {
		t.Fatalf("got %s", got)
	}
	if got := MaskRedemptionKey("ABC"); got != "A**" {
		t.Fatalf("got %s", got)
	}
}

func testAlert() *RedemptionAlert {
	return &RedemptionAlert{
		Rule: RuleUserBurst, RuleLabel: "单用户高频兑换", Level: "critical", Title: "t", Message: "m",
		FirstTime: 1_700_000_000, LastTime: 1_700_000_100,
		Samples: []RedemptionAlertSample{{ID: 1, Key: "ABCD******MNOP", UserID: 7, Username: "bob", QuotaUSD: 1, RedeemedTime: 1_700_000_050}},
	}
}

func TestBuildWebhookDingtalkSign(t *testing.T) {
	now := time.UnixMilli(1_700_000_000_123)
	cfg := RedemptionWebhookConfig{Type: "dingtalk", URL: "https://oapi.dingtalk.com/robot/send?access_token=abc", Secret: "SECxyz"}
	target, body, _, err := buildWebhookRequest(cfg, testAlert(), now)
	if err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(target)
	q := u.Query()
	if q.Get("access_token") != "abc" || q.Get("timestamp") != "1700000000123" {
		t.Fatalf("bad target %s", target)
	}
	mac := hmac.New(sha256.New, []byte("SECxyz"))
	mac.Write([]byte("1700000000123\nSECxyz"))
	if q.Get("sign") != base64.StdEncoding.EncodeToString(mac.Sum(nil)) {
		t.Fatalf("bad sign %s", q.Get("sign"))
	}
	var payload map[string]interface{}
	_ = json.Unmarshal(body, &payload)
	if payload["msgtype"] != "markdown" {
		t.Fatalf("bad payload %s", body)
	}
}

func TestBuildWebhookFeishuAndGeneric(t *testing.T) {
	now := time.Unix(1_700_000_000, 0)
	_, body, _, err := buildWebhookRequest(RedemptionWebhookConfig{Type: "feishu", URL: "https://open.feishu.cn/x", Secret: "s"}, testAlert(), now)
	if err != nil {
		t.Fatal(err)
	}
	var fs map[string]interface{}
	_ = json.Unmarshal(body, &fs)
	mac := hmac.New(sha256.New, []byte("1700000000\ns"))
	if fs["msg_type"] != "text" || fs["timestamp"] != "1700000000" || fs["sign"] != base64.StdEncoding.EncodeToString(mac.Sum(nil)) {
		t.Fatalf("bad feishu payload %s", body)
	}

	_, body, headers, err := buildWebhookRequest(RedemptionWebhookConfig{Type: "generic", URL: "https://example.com/hook", Secret: "k"}, testAlert(), now)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(headers["X-Webhook-Signature"], "sha256=") || headers["X-Webhook-Timestamp"] != "1700000000" {
		t.Fatalf("missing generic signature headers: %+v", headers)
	}
	var gp map[string]interface{}
	_ = json.Unmarshal(body, &gp)
	if gp["event"] != "redemption.anomaly" || gp["alert"] == nil {
		t.Fatalf("bad generic payload %s", body)
	}
}

func TestCheckBotResponse(t *testing.T) {
	if err := checkBotResponse("wecom", []byte(`{"errcode":93000,"errmsg":"invalid webhook url"}`)); err == nil {
		t.Fatal("expected wecom error")
	}
	if err := checkBotResponse("feishu", []byte(`{"code":19021,"msg":"sign match fail"}`)); err == nil {
		t.Fatal("expected feishu error")
	}
	if err := checkBotResponse("dingtalk", []byte(`{"errcode":0,"errmsg":"ok"}`)); err != nil {
		t.Fatal(err)
	}
	if err := checkBotResponse("generic", []byte(`{"code":500}`)); err != nil {
		t.Fatal("generic should not inspect body")
	}
}

func TestBuildWebhookTelegram(t *testing.T) {
	a := testAlert()
	a.Title = "用户 <script> & co"
	cfg := RedemptionWebhookConfig{Type: "telegram", Secret: "123:ABC", ChatID: "-1001"}
	target, body, _, err := buildWebhookRequest(cfg, a, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	if target != "https://api.telegram.org/bot123:ABC/sendMessage" {
		t.Fatalf("bad target %s", target)
	}
	var p map[string]interface{}
	_ = json.Unmarshal(body, &p)
	text, _ := p["text"].(string)
	if p["chat_id"] != "-1001" || p["parse_mode"] != "HTML" || !strings.Contains(text, "&lt;script&gt; &amp; co") || !strings.Contains(text, "<code>ABCD******MNOP</code>") {
		t.Fatalf("bad telegram payload %s", body)
	}

	cfg.URL = "https://tg.example.com/"
	target, _, _, _ = buildWebhookRequest(cfg, a, time.Now())
	if target != "https://tg.example.com/bot123:ABC/sendMessage" {
		t.Fatalf("custom api base not applied: %s", target)
	}
}

func TestTelegramErrorsRedactToken(t *testing.T) {
	if err := checkBotResponse("telegram", []byte(`{"ok":false,"error_code":400,"description":"Bad Request: chat not found"}`)); err == nil || !strings.Contains(err.Error(), "chat not found") {
		t.Fatalf("expected telegram error, got %v", err)
	}
	if err := checkBotResponse("telegram", []byte(`{"ok":true,"result":{}}`)); err != nil {
		t.Fatal(err)
	}
	// 连接失败时 Go 的错误里会带完整 URL，Token 必须被打码
	cfg := RedemptionWebhookConfig{Type: "telegram", Secret: "999:SECRET", ChatID: "1", URL: "http://127.0.0.1:1"}
	err := SendRedemptionWebhook(cfg, testAlert())
	if err == nil || strings.Contains(err.Error(), "999:SECRET") || !strings.Contains(err.Error(), "***") {
		t.Fatalf("token not redacted: %v", err)
	}
}

func TestApplyDeliveryResults(t *testing.T) {
	a := &RedemptionAlert{}
	applyDeliveryResults(a, []WebhookDeliveryResult{{Name: "a", Status: "sent"}, {Name: "b", Status: "failed", Error: "x"}})
	if a.WebhookStatus != "partial" || a.WebhookError != "b: x" || len(a.WebhookResults) != 2 {
		t.Fatalf("unexpected partial: %+v", a)
	}
	applyDeliveryResults(a, []WebhookDeliveryResult{{Name: "a", Status: "sent"}})
	if a.WebhookStatus != "sent" || a.WebhookError != "" {
		t.Fatalf("unexpected sent: %+v", a)
	}
	applyDeliveryResults(a, []WebhookDeliveryResult{{Name: "a", Status: "failed", Error: "e"}})
	if a.WebhookStatus != "failed" {
		t.Fatalf("unexpected failed: %+v", a)
	}
	dispatchAlertToChannels(nil, a)
	if a.WebhookStatus != "disabled" {
		t.Fatalf("no channels should be disabled, got %s", a.WebhookStatus)
	}
}
