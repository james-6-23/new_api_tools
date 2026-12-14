package service

import (
	"strings"
	"testing"

	"github.com/jmoiron/sqlx"
	"github.com/new-api-tools/backend/internal/database"
	_ "modernc.org/sqlite"
)

// installSQLiteForTests replaces the global manager with an in-memory SQLite.
// Sufficient for buildTopUpWhere (only Placeholder is touched) and ExportTopUpsToCSV
// (real query execution).
func installSQLiteForTests(t *testing.T) *sqlx.DB {
	t.Helper()
	db, err := sqlx.Connect("sqlite", ":memory:")
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	database.SetForTesting(&database.Manager{DB: db, IsPG: false})
	t.Cleanup(func() { _ = db.Close() })
	return db
}

func TestBuildTopUpWhere_PendingIncludesNULL(t *testing.T) {
	installSQLiteForTests(t)

	where, _, _ := buildTopUpWhere(ListTopUpParams{Status: "pending"})

	// 关键诉求：pending 走统一归一化状态桶，必须涵盖 NULL / 空值，
	// 同时不能把 expired 或 unknown 混入待处理。
	for _, marker := range []string{"COALESCE(t.status, '')", "'pending'", "'expired'", "'unknown'"} {
		if !strings.Contains(where, marker) {
			t.Errorf("pending where missing marker %s, got: %s", marker, where)
		}
	}
	if !strings.Contains(where, "= ?") {
		t.Fatalf("pending where should compare normalized bucket with a placeholder, got: %s", where)
	}
}

func TestBuildTopUpWhere_StatusFiltersUseNormalizedBucket(t *testing.T) {
	installSQLiteForTests(t)

	for _, status := range []string{"success", "failed", "pending", "expired", "unknown"} {
		where, _, _ := buildTopUpWhere(ListTopUpParams{Status: status})
		if !strings.Contains(where, "CASE") || !strings.Contains(where, "= ?") {
			t.Errorf("status=%s should use normalized CASE bucket, got: %s", status, where)
		}
	}
}

func TestBuildTopUpWhere_FilterCombination(t *testing.T) {
	installSQLiteForTests(t)

	uid := int64(42)
	where, args, next := buildTopUpWhere(ListTopUpParams{
		UserID:        &uid,
		Status:        "success",
		PaymentMethod: "alipay",
		TradeNo:       "ABC",
		StartDate:     "2026-01-01",
		EndDate:       "2026-01-31",
	})

	// SQLite 走 ? 占位符，placeholder index 用 1 起，结束后 next 应等于已用 placeholder 数 + 1
	if next < 6 {
		t.Errorf("next placeholder index too low: %d", next)
	}
	if len(args) < 5 {
		t.Errorf("expected >=5 args, got %d", len(args))
	}
	for _, frag := range []string{
		"t.user_id = ?",
		"t.payment_method = ?",
		"t.trade_no = ?", // "ABC" is a complete trade_no → exact match on the unique index
		"t.create_time >= ?",
		"t.create_time <= ?",
	} {
		if !strings.Contains(where, frag) {
			t.Errorf("missing fragment %q in: %s", frag, where)
		}
	}
}

func TestBuildTopUpWhere_TradeNoSmartMatch(t *testing.T) {
	installSQLiteForTests(t)

	// Complete trade_no (no wildcard / whitespace) → exact equality, hits the
	// unique top_ups_trade_no_key index.
	where, args, _ := buildTopUpWhere(ListTopUpParams{TradeNo: "2026053112345678"})
	if !strings.Contains(where, "t.trade_no = ?") {
		t.Errorf("complete trade_no should use exact match, got: %s", where)
	}
	if len(args) != 1 || args[0] != "2026053112345678" {
		t.Errorf("exact match arg should be the raw trade_no, got: %v", args)
	}

	// Fragment (contains a space) → LIKE substring match.
	where, args, _ = buildTopUpWhere(ListTopUpParams{TradeNo: "2026 053"})
	if !strings.Contains(where, "t.trade_no LIKE ?") {
		t.Errorf("fragment trade_no should use LIKE, got: %s", where)
	}
	if len(args) != 1 || args[0] != "%2026 053%" {
		t.Errorf("LIKE arg should be wrapped in %%, got: %v", args)
	}
}

func TestBuildTopUpWhere_UsernameFuzzyMatch(t *testing.T) {
	installSQLiteForTests(t)

	where, args, _ := buildTopUpWhere(ListTopUpParams{Username: "alice"})
	if !strings.Contains(where, "u.username LIKE ?") {
		t.Errorf("username filter should LIKE-match against the joined users table, got: %s", where)
	}
	if len(args) != 1 || args[0] != "%alice%" {
		t.Errorf("username LIKE arg should be wrapped in %%, got: %v", args)
	}
}

func TestBuildTopUpWhere_PaymentProviderMissingColumnReturnsNoRows(t *testing.T) {
	installSQLiteForTests(t)

	where, args, _ := buildTopUpWhere(ListTopUpParams{PaymentProvider: "stripe"})
	if where != "1=0" {
		t.Fatalf("missing payment_provider column should produce an empty-match filter, got: %s", where)
	}
	if len(args) != 0 {
		t.Fatalf("missing payment_provider column should not add args, got %v", args)
	}
}

func TestBuildTopUpWhere_NoParams(t *testing.T) {
	installSQLiteForTests(t)

	where, args, _ := buildTopUpWhere(ListTopUpParams{})
	if where != "1=1" {
		t.Errorf("empty params should yield 1=1, got: %s", where)
	}
	if len(args) != 0 {
		t.Errorf("expected 0 args, got %d", len(args))
	}
}

func TestListTopUpRecords_PaymentProviderColumnOptional(t *testing.T) {
	db := installSQLiteForTests(t)
	db.MustExec(`
		CREATE TABLE users (
			id INTEGER PRIMARY KEY,
			username TEXT
		);
		CREATE TABLE top_ups (
			id INTEGER PRIMARY KEY,
			user_id INTEGER,
			amount INTEGER,
			money REAL,
			trade_no TEXT,
			payment_method TEXT,
			create_time INTEGER,
			complete_time INTEGER,
			status TEXT
		);
	`)
	db.MustExec(`INSERT INTO users (id, username) VALUES (1, 'alice')`)
	db.MustExec(`INSERT INTO top_ups (id, user_id, amount, money, trade_no, payment_method, create_time, complete_time, status)
		VALUES (1, 1, 100, 10, 'trade-1', 'alipay', 1710000000, 1710000010, 'success')`)

	got, err := ListTopUpRecords(ListTopUpParams{Page: 1, PageSize: 20})
	if err != nil {
		t.Fatalf("ListTopUpRecords returned error without payment_provider column: %v", err)
	}
	if len(got.Items) != 1 {
		t.Fatalf("items = %d, want 1", len(got.Items))
	}
	if got.Items[0].PaymentProvider != "" {
		t.Fatalf("payment_provider = %q, want empty fallback", got.Items[0].PaymentProvider)
	}
}

func TestTopUpAnomalyReasons_AllowsSuccessfulMissingCompleteTime(t *testing.T) {
	reasons := topUpAnomalyReasons(TopUpRecord{
		Amount:       100,
		Money:        10,
		TradeNo:      "trade-1",
		CreateTime:   1710000000,
		CompleteTime: 0,
		StatusBucket: "success",
	}, 1710003600, 2)
	if len(reasons) != 0 {
		t.Fatalf("successful top-up with nullable complete_time should not be anomalous, got %v", reasons)
	}
}

func TestBuildTopUpWhere_PaymentMethodMultiValue(t *testing.T) {
	installSQLiteForTests(t)

	where, args, _ := buildTopUpWhere(ListTopUpParams{PaymentMethod: "alipay"})
	if where != "t.payment_method = ?" || len(args) != 1 || args[0] != "alipay" {
		t.Fatalf("single method should use equality, got %q %v", where, args)
	}

	where, args, next := buildTopUpWhere(ListTopUpParams{PaymentMethod: " usdt , usdt.trc20,,usdt.bep20,usdt "})
	if where != "t.payment_method IN (?, ?, ?)" {
		t.Fatalf("multi method should use IN with deduped values, got %q", where)
	}
	if len(args) != 3 || args[0] != "usdt" || args[1] != "usdt.trc20" || args[2] != "usdt.bep20" {
		t.Fatalf("unexpected args: %v", args)
	}
	if next != 4 {
		t.Fatalf("next placeholder index should be 4, got %d", next)
	}

	where, args, _ = buildTopUpWhere(ListTopUpParams{PaymentMethod: " , "})
	if where != "1=1" || len(args) != 0 {
		t.Fatalf("blank multi value should be ignored, got %q %v", where, args)
	}
}

func TestSplitFilterValuesLimit(t *testing.T) {
	got := splitFilterValues("a,b,c,d", 2)
	if len(got) != 2 || got[0] != "a" || got[1] != "b" {
		t.Fatalf("limit not applied: %v", got)
	}
}
