package service

import (
	"math"
	"testing"

	"github.com/jmoiron/sqlx"
)

func setupTopUpDetailFixtures(t *testing.T) *sqlx.DB {
	t.Helper()
	db := installSQLiteForTests(t)
	db.MustExec(`
		CREATE TABLE users (
			id INTEGER PRIMARY KEY,
			username TEXT,
			display_name TEXT,
			"group" TEXT,
			email TEXT,
			role INTEGER,
			status INTEGER,
			quota INTEGER,
			used_quota INTEGER,
			inviter_id INTEGER,
			created_at INTEGER,
			last_login_at INTEGER
		);
		CREATE TABLE top_ups (
			id INTEGER PRIMARY KEY,
			user_id INTEGER,
			amount INTEGER,
			money REAL,
			trade_no TEXT,
			payment_method TEXT,
			payment_provider TEXT,
			create_time INTEGER,
			complete_time INTEGER,
			status TEXT
		);
		CREATE TABLE logs (
			id INTEGER PRIMARY KEY,
			user_id INTEGER,
			created_at INTEGER,
			type INTEGER,
			content TEXT,
			ip TEXT,
			other TEXT
		);
	`)
	db.MustExec(`INSERT INTO users VALUES (1, 'alice', 'Alice', 'vip', 'alice@example.com', 1, 1, 1000000, 500000, 0, 1709000000, 1710000500)`)
	db.MustExec(`INSERT INTO users VALUES (2, 'bob', '', 'default', '', 1, 1, 0, 0, 1, 1709000000, 0)`)
	// alice: 1 epay success, 1 creem success (raw quota), 1 pending
	db.MustExec(`INSERT INTO top_ups VALUES (1, 1, 10, 72.5, 'T1', 'alipay', 'epay', 1710000000, 1710000006, 'success')`)
	db.MustExec(`INSERT INTO top_ups VALUES (2, 1, 2500000, 5, 'T2', 'creem', 'creem', 1710001000, 1710001010, 'success')`)
	db.MustExec(`INSERT INTO top_ups VALUES (3, 1, 20, 145, 'T3', 'wxpay', 'epay', 1710002000, 0, 'pending')`)
	// bob: one success via stripe
	db.MustExec(`INSERT INTO top_ups VALUES (4, 2, 7, 7, 'T4', 'stripe', 'stripe', 1710003000, 1710003020, 'success')`)

	db.MustExec(`INSERT INTO logs VALUES (100, 1, 1710000007, 1, '使用在线充值成功，充值金额: $10.00，支付金额：72.500000', '1.2.3.4',
		'{"admin_info":{"caller_ip":"1.2.3.4","node_name":"node-a","server_ip":"10.0.0.1","payment_method":"alipay","callback_payment_method":"epay","version":"v1"}}')`)
	db.MustExec(`INSERT INTO logs VALUES (101, 1, 1710000300, 1, '通过兑换码充值 $5.00，兑换码ID 9', '', '')`)
	// 非 type=1 的日志不应被返回
	db.MustExec(`INSERT INTO logs VALUES (102, 1, 1710000008, 2, 'consume', '', '')`)
	return db
}

func TestTopUpCreditedUSD_ByProvider(t *testing.T) {
	cases := []struct {
		provider, method string
		amount           int64
		money            float64
		want             float64
	}{
		{"epay", "alipay", 10, 72.5, 10},
		{"creem", "creem", 2500000, 5, 5},
		{"", "creem", 500000, 1, 1}, // 老库无 payment_provider 时按 method 回退
		{"stripe", "stripe", 7, 6.5, 6.5},
		{"waffo", "card", 3, 21, 3},
	}
	for _, c := range cases {
		if got := topUpCreditedUSD(c.provider, c.method, c.amount, c.money); math.Abs(got-c.want) > 1e-9 {
			t.Errorf("topUpCreditedUSD(%q,%q,%d,%v)=%v want %v", c.provider, c.method, c.amount, c.money, got, c.want)
		}
	}
}

func TestGetTopUpStatisticsFiltered_FollowsFilters(t *testing.T) {
	setupTopUpDetailFixtures(t)

	all, err := GetTopUpStatisticsFiltered(ListTopUpParams{})
	if err != nil {
		t.Fatalf("stats: %v", err)
	}
	if all.TotalCount != 4 || all.SuccessCount != 3 || all.PendingCount != 1 {
		t.Fatalf("unexpected totals: %+v", all)
	}
	// 10 (epay) + 5 (creem raw quota 2.5M / 500k) + 7 (stripe money) = 22
	if math.Abs(all.SuccessCreditedUSD-22) > 1e-6 {
		t.Fatalf("success_credited_usd = %v, want 22", all.SuccessCreditedUSD)
	}
	if all.AvgCompletionSecs <= 0 {
		t.Fatalf("avg completion should be > 0, got %v", all.AvgCompletionSecs)
	}

	uid := int64(1)
	one, err := GetTopUpStatisticsFiltered(ListTopUpParams{UserID: &uid, Status: "success"})
	if err != nil {
		t.Fatalf("stats user: %v", err)
	}
	// Status 应被忽略：卡片本身按状态拆分
	if one.TotalCount != 3 || one.SuccessCount != 2 || one.PendingCount != 1 {
		t.Fatalf("user-filtered stats mismatch: %+v", one)
	}

	byMethod, err := GetTopUpStatisticsFiltered(ListTopUpParams{PaymentMethod: "stripe"})
	if err != nil {
		t.Fatalf("stats method: %v", err)
	}
	if byMethod.TotalCount != 1 || byMethod.SuccessMoney != 7 {
		t.Fatalf("method-filtered stats mismatch: %+v", byMethod)
	}
}

func TestGetTopUpDetail_AggregatesUserAndLogs(t *testing.T) {
	setupTopUpDetailFixtures(t)

	d, err := GetTopUpDetail(1)
	if err != nil {
		t.Fatalf("detail: %v", err)
	}
	if d.Record.ID != 1 || d.Record.CreditedUSD != 10 {
		t.Fatalf("record mismatch: %+v", d.Record)
	}
	if !d.User.Exists || d.User.Group != "vip" || d.User.Email != "al***@example.com" || d.User.QuotaUSD != 2 {
		t.Fatalf("user snapshot mismatch: %+v", d.User)
	}
	if d.UserStats.TotalOrders != 3 || d.UserStats.SuccessOrders != 2 || !d.UserStats.IsFirstPayment || d.UserStats.SuccessSeq != 1 {
		t.Fatalf("user stats mismatch: %+v", d.UserStats)
	}
	if len(d.CallbackLogs) != 2 {
		t.Fatalf("expected 2 type=1 logs in window, got %d: %+v", len(d.CallbackLogs), d.CallbackLogs)
	}
	best := d.CallbackLogs[0]
	if !best.BestMatch || best.Kind != "topup" || best.CallerIP != "1.2.3.4" || best.NodeName != "node-a" || best.OffsetSeconds != 1 {
		t.Fatalf("best match log mismatch: %+v", best)
	}
	if d.CallbackLogs[1].Kind != "redemption" || d.CallbackLogs[1].BestMatch {
		t.Fatalf("redemption log should not be best match: %+v", d.CallbackLogs[1])
	}
	if d.ManualCompleted {
		t.Fatalf("epay callback should not be flagged as manual")
	}
	if len(d.RecentOrders) != 2 {
		t.Fatalf("recent orders should exclude current, got %d", len(d.RecentOrders))
	}

	d2, err := GetTopUpDetail(2)
	if err != nil {
		t.Fatalf("detail 2: %v", err)
	}
	if d2.UserStats.SuccessSeq != 2 || d2.UserStats.IsFirstPayment {
		t.Fatalf("second success order seq mismatch: %+v", d2.UserStats)
	}
	if d2.Record.CreditedUSD != 5 {
		t.Fatalf("creem credited usd = %v, want 5", d2.Record.CreditedUSD)
	}

	if _, err := GetTopUpDetail(999); err != ErrTopUpNotFound {
		t.Fatalf("missing id should return ErrTopUpNotFound, got %v", err)
	}
}

func TestMarkRetriedPendingTopUps(t *testing.T) {
	db := setupTopUpDetailFixtures(t)
	// alice 的 pending 订单 #3 之后 10 分钟内又成功支付一笔
	db.MustExec(`INSERT INTO top_ups VALUES (5, 1, 20, 145, 'T5', 'wxpay', 'epay', 1710002600, 1710002610, 'success')`)
	// bob 的 pending 订单没有后续成功单
	db.MustExec(`INSERT INTO top_ups VALUES (6, 2, 5, 36, 'T6', 'alipay', 'epay', 1710004000, 0, 'pending')`)

	items := []TopUpAnomalyRecord{
		{TopUpRecord: TopUpRecord{ID: 3, UserID: 1, CreateTime: 1710002000, StatusBucket: "pending", AnomalyReasons: []string{"超时待支付"}}, AgeHours: 30},
		{TopUpRecord: TopUpRecord{ID: 6, UserID: 2, CreateTime: 1710004000, StatusBucket: "pending", AnomalyReasons: []string{"超时待支付"}}, AgeHours: 30},
		{TopUpRecord: TopUpRecord{ID: 7, UserID: 2, CreateTime: 1710004000, StatusBucket: "success", AnomalyReasons: []string{"金额异常"}}, AgeHours: 1},
	}
	markRetriedPendingTopUps(items)
	if !items[0].RetriedSuccess {
		t.Fatalf("alice pending order should be marked retried")
	}
	if items[1].RetriedSuccess {
		t.Fatalf("bob pending order should not be marked retried")
	}
	if got := topUpAnomalySeverity(items[0]); got != "low" {
		t.Errorf("retried pending severity = %s, want low", got)
	}
	if got := topUpAnomalySeverity(items[1]); got != "high" {
		t.Errorf("stale (>24h) pending severity = %s, want high", got)
	}
	if got := topUpAnomalySeverity(items[2]); got != "high" {
		t.Errorf("invalid money severity = %s, want high", got)
	}
}
