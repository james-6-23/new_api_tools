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
	cfg := RedemptionMonitorConfig{ScanIntervalSeconds: 1, Webhook: RedemptionWebhookConfig{Type: "unknown", URL: "  https://x  "}}
	cfg.normalize()
	if cfg.ScanIntervalSeconds != 15 || cfg.CooldownMinutes != 30 || cfg.UserBurst.MaxCount != 5 || cfg.UserQuota.MaxQuotaUSD != 100 {
		t.Fatalf("unexpected normalized config: %+v", cfg)
	}
	if cfg.Webhook.Type != "generic" || cfg.Webhook.URL != "https://x" {
		t.Fatalf("unexpected webhook normalize: %+v", cfg.Webhook)
	}
}

func TestConfigUpdateKeepsSecretWhenOmitted(t *testing.T) {
	var req RedemptionMonitorConfigUpdate
	if err := json.Unmarshal([]byte(`{"enabled":true,"webhook":{"enabled":true,"type":"dingtalk","url":"https://oapi.dingtalk.com/robot/send?access_token=x"}}`), &req); err != nil {
		t.Fatal(err)
	}
	if req.Webhook.Secret != nil || req.Webhook.Type != "dingtalk" || !req.Enabled {
		t.Fatalf("unexpected decode: %+v", req)
	}
	if err := json.Unmarshal([]byte(`{"webhook":{"secret":""}}`), &req); err != nil {
		t.Fatal(err)
	}
	if req.Webhook.Secret == nil || *req.Webhook.Secret != "" {
		t.Fatal("explicit empty secret should be decoded as clear request")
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
