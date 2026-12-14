package service

import (
	"testing"
	"time"
)

func TestLegacySchemaGracefulDegradation(t *testing.T) {
	ResetSchemaCapabilitiesCache()
	db := installSQLiteForTests(t)

	// Legacy minimal schema without any NewAPI v1.0 tables/columns
	db.MustExec(`
		CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT);
		CREATE TABLE logs (id INTEGER PRIMARY KEY, created_at INTEGER, type INTEGER);
		CREATE TABLE tokens (id INTEGER PRIMARY KEY, "key" TEXT, name TEXT, user_id INTEGER, "group" TEXT);
	`)

	caps := GetSchemaCapabilities()
	if caps.PerfMetrics || caps.SystemInstances || caps.AuditLogs || caps.UserSessions || caps.Subscriptions || caps.QuotaCacheTokens || caps.LogsUpstreamReqID || caps.TokensAutoGroups {
		t.Fatalf("expected all v1.0 capabilities false on legacy schema, got %+v", caps)
	}

	obs := NewObservabilityService()
	inst, err := obs.GetSystemInstances()
	if err != nil || inst["supported"] != false {
		t.Fatalf("GetSystemInstances legacy failed: err=%v data=%v", err, inst)
	}
	perf, err := obs.GetPerfMetricsSummary("24h", "")
	if err != nil || perf["supported"] != false {
		t.Fatalf("GetPerfMetricsSummary legacy failed: err=%v data=%v", err, perf)
	}
	audit, err := obs.ListNativeAuditLogs(NativeAuditLogParams{Page: 1, PageSize: 10})
	if err != nil || audit["supported"] != false {
		t.Fatalf("ListNativeAuditLogs legacy failed: err=%v data=%v", err, audit)
	}
	sess, err := obs.GetUserSessions(1, 10)
	if err != nil || sess["supported"] != false {
		t.Fatalf("GetUserSessions legacy failed: err=%v data=%v", err, sess)
	}

	sub := NewSubscriptionService()
	subOv, err := sub.GetOverview(30)
	if err != nil || subOv["supported"] != false {
		t.Fatalf("SubscriptionService.GetOverview legacy failed: err=%v data=%v", err, subOv)
	}
}

func TestNewAPIV1ObservabilityAndSubscriptions(t *testing.T) {
	ResetSchemaCapabilitiesCache()
	db := installSQLiteForTests(t)
	now := time.Now().Unix()

	schema := `
	CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT);
	CREATE TABLE system_instances (
		node_name TEXT PRIMARY KEY,
		info TEXT,
		started_at INTEGER,
		last_seen_at INTEGER,
		created_at INTEGER,
		updated_at INTEGER
	);
	CREATE TABLE perf_metrics (
		id INTEGER PRIMARY KEY,
		model_name TEXT,
		"group" TEXT,
		bucket_ts INTEGER,
		request_count INTEGER,
		success_count INTEGER,
		total_latency_ms INTEGER,
		ttft_sum_ms INTEGER,
		ttft_count INTEGER,
		output_tokens INTEGER,
		generation_ms INTEGER
	);
	CREATE TABLE audit_logs (
		id INTEGER PRIMARY KEY,
		event_id TEXT,
		user_id INTEGER,
		username TEXT,
		actor_role INTEGER,
		created_at INTEGER,
		category TEXT,
		action TEXT,
		token_ref TEXT,
		auth_method TEXT,
		ip TEXT,
		user_agent TEXT,
		method TEXT,
		route TEXT,
		status INTEGER,
		success BOOLEAN,
		request_id TEXT,
		content TEXT
	);
	CREATE TABLE user_sessions (
		sid TEXT PRIMARY KEY,
		user_id INTEGER,
		status TEXT,
		login_method TEXT,
		ip TEXT,
		user_agent TEXT,
		created_at INTEGER,
		last_active_at INTEGER,
		expires_at INTEGER,
		revoked_at INTEGER,
		revoked_reason TEXT
	);
	CREATE TABLE quota_data (
		id INTEGER PRIMARY KEY,
		user_id INTEGER,
		username TEXT,
		model_name TEXT,
		created_at INTEGER,
		token_used INTEGER,
		count INTEGER,
		quota INTEGER,
		cache_read_tokens INTEGER,
		cache_creation_tokens INTEGER
	);
	CREATE TABLE subscription_plans (
		id INTEGER PRIMARY KEY,
		title TEXT,
		subtitle TEXT,
		price_amount REAL,
		currency TEXT,
		duration_unit TEXT,
		duration_value INTEGER,
		enabled BOOLEAN,
		sort_order INTEGER,
		allow_balance_pay BOOLEAN,
		upgrade_group TEXT,
		downgrade_group TEXT,
		total_amount INTEGER,
		quota_reset_period TEXT,
		max_purchase_per_user INTEGER,
		created_at INTEGER,
		updated_at INTEGER
	);
	CREATE TABLE subscription_orders (
		id INTEGER PRIMARY KEY,
		user_id INTEGER,
		plan_id INTEGER,
		money REAL,
		trade_no TEXT,
		payment_method TEXT,
		payment_provider TEXT,
		status TEXT,
		create_time INTEGER,
		complete_time INTEGER
	);
	CREATE TABLE user_subscriptions (
		id INTEGER PRIMARY KEY,
		user_id INTEGER,
		plan_id INTEGER,
		amount_total INTEGER,
		amount_used INTEGER,
		start_time INTEGER,
		end_time INTEGER,
		status TEXT,
		source TEXT,
		next_reset_time INTEGER,
		upgrade_group TEXT,
		prev_user_group TEXT,
		downgrade_group TEXT
	);`

	db.MustExec(schema)
	db.MustExec(`INSERT INTO users (id, username) VALUES (1, 'kyx'), (2, 'alice')`)

	// 1. system_instances (1 online, 1 stale)
	db.MustExec(`INSERT INTO system_instances (node_name, info, started_at, last_seen_at, created_at, updated_at) VALUES
		('node-master', '{"role":{"is_master":true},"runtime":{"version":"v1.0.0-rc.52","goos":"linux","goarch":"arm64"},"resources":{"cpu":{"usage_percent":12.4},"memory":{"usage_percent":45.8}}}', ?, ?, ?, ?),
		('node-worker-stale', '{"role":{"is_master":false},"resources":{"cpu":{"usage_percent":0},"memory":{"usage_percent":0},"storage":{"total_bytes":1000,"used_bytes":632,"used_percent":63.2}}}', ?, ?, ?, ?)`,
		now-3600, now-10, now-3600, now-10,
		now-7200, now-300, now-7200, now-300,
	)

	// 2. perf_metrics (TTFT = 400ms, TPS = 50 tok/s)
	db.MustExec(`INSERT INTO perf_metrics (id, model_name, "group", bucket_ts, request_count, success_count, total_latency_ms, ttft_sum_ms, ttft_count, output_tokens, generation_ms) VALUES
		(1, 'claude-sonnet-4-5', 'vip', ?, 10, 9, 25000, 3600, 9, 4500, 90000),
		(2, 'gpt-5', 'hourly', ?, 4, 4, 8000, 2000, 4, 1000, 20000)`,
		now-600,
		// NewAPI only persists closed hourly buckets: the newest row is the previous hour.
		now-now%3600-3600,
	)

	// 3. audit_logs
	db.MustExec(`INSERT INTO audit_logs (id, event_id, user_id, username, actor_role, created_at, category, action, ip, method, route, status, success, content) VALUES
		(1, 'evt-1', 1, 'kyx', 100, ?, 'channel', 'update_channel', '10.0.0.1', 'PUT', '/api/channel/', 200, 1, 'Updated OpenAI channel')`,
		now-120,
	)

	// 4. user_sessions
	db.MustExec(`INSERT INTO user_sessions (sid, user_id, status, login_method, ip, user_agent, created_at, last_active_at, expires_at, revoked_at, revoked_reason) VALUES
		('abcdef1234567890', 2, 'active', 'github', '8.8.8.8', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0.0.0 Safari/537.36', ?, ?, ?, 0, '')`,
		now-1800, now-60, now+86400,
	)

	// 5. subscriptions
	db.MustExec(`INSERT INTO subscription_plans (id, title, subtitle, price_amount, currency, duration_unit, duration_value, enabled, sort_order, allow_balance_pay, upgrade_group, downgrade_group, total_amount, quota_reset_period, max_purchase_per_user) VALUES
		(1, 'Pro Monthly', '专业月卡', 20.0, 'USD', 'month', 1, 1, 10, 1, 'pro', 'default', 50000000, 'monthly', 0)`)
	db.MustExec(`INSERT INTO subscription_orders (id, user_id, plan_id, money, trade_no, payment_method, payment_provider, status, create_time, complete_time) VALUES
		(1, 2, 1, 20.0, 'SUB-001', 'stripe', 'stripe', 'success', ?, ?),
		(2, 2, 1, 20.0, 'SUB-002', 'alipay', 'epay', 'pending', ?, 0)`,
		now-3600, now-3550, now-300,
	)
	db.MustExec(`INSERT INTO user_subscriptions (id, user_id, plan_id, amount_total, amount_used, start_time, end_time, status, source, next_reset_time, upgrade_group, prev_user_group, downgrade_group) VALUES
		(1, 2, 1, 50000000, 12500000, ?, ?, 'active', 'order', ?, 'pro', 'default', 'default')`,
		now-3550, now+30*86400, now+86400,
	)

	caps := GetSchemaCapabilities()
	if !caps.PerfMetrics || !caps.SystemInstances || !caps.AuditLogs || !caps.UserSessions || !caps.Subscriptions || !caps.QuotaCacheTokens {
		t.Fatalf("expected v1.0 capabilities detected, got %+v", caps)
	}

	obs := NewObservabilityService()
	inst, err := obs.GetSystemInstances()
	if err != nil {
		t.Fatalf("GetSystemInstances: %v", err)
	}
	if inst["total_nodes"] != 2 || inst["online_nodes"] != 1 {
		t.Fatalf("unexpected instance counts: %+v", inst)
	}
	nodes := inst["items"].([]map[string]interface{})
	byName := map[string]map[string]interface{}{}
	for _, n := range nodes {
		byName[n["node_name"].(string)] = n
	}
	if m := byName["node-master"]; m["resources_sampled"] != true || m["cpu_percent"] != 12.4 || m["memory_percent"] != 45.8 {
		t.Fatalf("unexpected master node resources: %+v", m)
	}
	// CPU/memory reported as 0 => NewAPI performance monitor disabled; disk still reported.
	if w := byName["node-worker-stale"]; w["resources_sampled"] != false || w["cpu_percent"] != nil || w["memory_percent"] != nil || w["storage_percent"] != 63.2 || w["storage_total_bytes"] != int64(1000) {
		t.Fatalf("unexpected unsampled node resources: %+v", w)
	}

	hourly, err := obs.GetPerfMetricsSummary("1h", "hourly")
	if err != nil {
		t.Fatalf("GetPerfMetricsSummary 1h: %v", err)
	}
	if hm := hourly["models"].([]map[string]interface{}); len(hm) != 1 || hm[0]["model_name"] != "gpt-5" {
		t.Fatalf("1h window should include the previous closed hourly bucket, got %+v", hm)
	}

	perf, err := obs.GetPerfMetricsSummary("24h", "vip")
	if err != nil {
		t.Fatalf("GetPerfMetricsSummary: %v", err)
	}
	models := perf["models"].([]map[string]interface{})
	if len(models) != 1 || models[0]["avg_ttft_ms"] != 400.0 || models[0]["output_tps"] != 50.0 {
		t.Fatalf("unexpected perf summary: %+v", models)
	}

	trend, err := obs.GetPerfMetricsTrend("24h", "claude-sonnet-4-5")
	if err != nil || len(trend["points"].([]map[string]interface{})) != 1 {
		t.Fatalf("GetPerfMetricsTrend failed: err=%v trend=%+v", err, trend)
	}

	audit, err := obs.ListNativeAuditLogs(NativeAuditLogParams{Page: 1, PageSize: 10, Category: "channel"})
	if err != nil || audit["total"] != int64(1) {
		t.Fatalf("ListNativeAuditLogs failed: err=%v audit=%+v", err, audit)
	}

	sess, err := obs.GetUserSessions(2, 10)
	if err != nil || sess["active_count"] != 1 {
		t.Fatalf("GetUserSessions failed: err=%v sess=%+v", err, sess)
	}
	sessItems := sess["items"].([]map[string]interface{})
	if sessItems[0]["device_summary"] != "macOS · Chrome" {
		t.Fatalf("unexpected device_summary: %v", sessItems[0]["device_summary"])
	}

	sub := NewSubscriptionService()
	ov, err := sub.GetOverview(30)
	if err != nil {
		t.Fatalf("sub.GetOverview: %v", err)
	}
	if ov["active_subscriptions"] != int64(1) || ov["paid_orders"] != int64(1) || ov["total_revenue"] != 20.0 {
		t.Fatalf("unexpected subscription overview: %+v", ov)
	}

	plans, err := sub.ListPlans()
	if err != nil || len(plans["items"].([]map[string]interface{})) != 1 {
		t.Fatalf("sub.ListPlans: err=%v plans=%+v", err, plans)
	}

	orders, err := sub.ListOrders(SubscriptionOrderParams{Page: 1, PageSize: 10, Status: "paid"})
	if err != nil || orders["total"] != int64(1) {
		t.Fatalf("sub.ListOrders: err=%v orders=%+v", err, orders)
	}

	activeSubs, err := sub.ListUserSubscriptions(UserSubscriptionParams{Page: 1, PageSize: 10, Status: "active"})
	if err != nil || activeSubs["total"] != int64(1) {
		t.Fatalf("sub.ListUserSubscriptions: err=%v activeSubs=%+v", err, activeSubs)
	}

	trends, err := sub.GetOrderTrends(7)
	if err != nil || len(trends["points"].([]map[string]interface{})) != 7 {
		t.Fatalf("sub.GetOrderTrends: err=%v trends=%+v", err, trends)
	}
}
