package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/new-api-tools/backend/internal/database"
)

// ErrTopUpNotFound 订单不存在
var ErrTopUpNotFound = errors.New("top-up not found")

// TopUpDetailUser 下单用户快照（只读 users 表）
type TopUpDetailUser struct {
	ID          int64   `json:"id"`
	Username    string  `json:"username"`
	DisplayName string  `json:"display_name"`
	Group       string  `json:"group"`
	Email       string  `json:"email"`
	Role        int64   `json:"role"`
	Status      int64   `json:"status"`
	QuotaUSD    float64 `json:"quota_usd"`
	UsedUSD     float64 `json:"used_quota_usd"`
	InviterID   int64   `json:"inviter_id"`
	CreatedAt   int64   `json:"created_at"`
	LastLoginAt int64   `json:"last_login_at"`
	Exists      bool    `json:"exists"`
}

// TopUpDetailUserStats 该用户的充值画像
type TopUpDetailUserStats struct {
	TotalOrders      int64   `json:"total_orders"`
	SuccessOrders    int64   `json:"success_orders"`
	SuccessMoney     float64 `json:"success_money"`
	PendingOrders    int64   `json:"pending_orders"`
	FirstSuccessTime int64   `json:"first_success_time"`
	LastSuccessTime  int64   `json:"last_success_time"`
	// IsFirstPayment 当前订单是否为该用户首笔成功充值
	IsFirstPayment bool `json:"is_first_payment"`
	// SuccessSeq 当前订单是该用户第几笔成功充值（非成功订单为 0）
	SuccessSeq int64 `json:"success_seq"`
}

// TopUpCallbackLog logs(type=1) 中与订单匹配的入账日志
type TopUpCallbackLog struct {
	ID            int64  `json:"id"`
	CreatedAt     int64  `json:"created_at"`
	Content       string `json:"content"`
	IP            string `json:"ip"`
	Kind          string `json:"kind"` // topup | manual | redemption | subscription | other
	CallerIP      string `json:"caller_ip,omitempty"`
	NodeName      string `json:"node_name,omitempty"`
	ServerIP      string `json:"server_ip,omitempty"`
	PaymentMethod string `json:"payment_method,omitempty"`
	CallbackVia   string `json:"callback_via,omitempty"`
	Version       string `json:"version,omitempty"`
	// OffsetSeconds 日志时间相对订单完成（或创建）时间的偏移
	OffsetSeconds int64 `json:"offset_seconds"`
	BestMatch     bool  `json:"best_match"`
}

// TopUpDetail 订单详情聚合
type TopUpDetail struct {
	Record       TopUpRecord          `json:"record"`
	User         TopUpDetailUser      `json:"user"`
	UserStats    TopUpDetailUserStats `json:"user_stats"`
	CallbackLogs []TopUpCallbackLog   `json:"callback_logs"`
	RecentOrders []TopUpRecord        `json:"recent_orders"`
	// ManualCompleted 根据入账日志推断：是否为管理员手动补单
	ManualCompleted bool `json:"manual_completed"`
}

func userGroupCol(isPG bool) string {
	if isPG {
		return `"group"`
	}
	return "`group`"
}

// GetTopUpDetail 聚合单笔订单的详情：订单本身、用户快照、用户充值画像、
// logs(type=1) 入账回调溯源（走 idx_logs_user_type_created 索引）与该用户最近订单。
func GetTopUpDetail(id int64) (*TopUpDetail, error) {
	rec, err := GetTopUpByID(id)
	if err != nil || rec == nil {
		return nil, ErrTopUpNotFound
	}

	out := &TopUpDetail{Record: *rec, CallbackLogs: []TopUpCallbackLog{}, RecentOrders: []TopUpRecord{}}
	out.User = loadTopUpDetailUser(rec.UserID)
	out.UserStats = loadTopUpDetailUserStats(*rec)
	out.CallbackLogs = loadTopUpCallbackLogs(*rec)
	for _, l := range out.CallbackLogs {
		if l.BestMatch && l.Kind == "manual" {
			out.ManualCompleted = true
		}
	}
	out.RecentOrders = loadRecentUserTopUps(rec.UserID, rec.ID, 8)
	return out, nil
}

func loadTopUpDetailUser(userID int64) TopUpDetailUser {
	u := TopUpDetailUser{ID: userID}
	if userID <= 0 {
		return u
	}
	db := database.Get()

	cols := []string{
		"COALESCE(username, '') as username",
		"COALESCE(display_name, '') as display_name",
		fmt.Sprintf("COALESCE(%s, '') as user_group", userGroupCol(db.IsPG)),
		"COALESCE(email, '') as email",
		"COALESCE(role, 0) as role",
		"COALESCE(status, 0) as status",
		"COALESCE(quota, 0) as quota",
		"COALESCE(used_quota, 0) as used_quota",
		"COALESCE(inviter_id, 0) as inviter_id",
	}
	if db.ColumnExists("users", "created_at") {
		cols = append(cols, "COALESCE(created_at, 0) as created_at")
	}
	if db.ColumnExists("users", "last_login_at") {
		cols = append(cols, "COALESCE(last_login_at, 0) as last_login_at")
	}

	query := db.RebindQuery(fmt.Sprintf("SELECT %s FROM users WHERE id = ?", strings.Join(cols, ", ")))
	row, err := db.QueryOneWithTimeout(5*time.Second, query, userID)
	if err != nil || row == nil {
		return u
	}
	u.Exists = true
	u.Username = rowString(row["username"])
	u.DisplayName = rowString(row["display_name"])
	u.Group = rowString(row["user_group"])
	u.Email = maskEmail(rowString(row["email"]))
	u.Role = toInt64(row["role"])
	u.Status = toInt64(row["status"])
	u.QuotaUSD = round2(toFloat64(row["quota"]) / 500000)
	u.UsedUSD = round2(toFloat64(row["used_quota"]) / 500000)
	u.InviterID = toInt64(row["inviter_id"])
	u.CreatedAt = toInt64(row["created_at"])
	u.LastLoginAt = toInt64(row["last_login_at"])
	return u
}

func loadTopUpDetailUserStats(rec TopUpRecord) TopUpDetailUserStats {
	stats := TopUpDetailUserStats{}
	if rec.UserID <= 0 {
		return stats
	}
	db := database.Get()
	bucket := topUpStatusBucketSQL("status")
	query := db.RebindQuery(fmt.Sprintf(`SELECT
		COUNT(*) as total_orders,
		COALESCE(SUM(CASE WHEN (%s) = 'success' THEN 1 ELSE 0 END), 0) as success_orders,
		COALESCE(SUM(CASE WHEN (%s) = 'success' THEN money ELSE 0 END), 0) as success_money,
		COALESCE(SUM(CASE WHEN (%s) = 'pending' THEN 1 ELSE 0 END), 0) as pending_orders,
		COALESCE(MIN(CASE WHEN (%s) = 'success' THEN create_time END), 0) as first_success_time,
		COALESCE(MAX(CASE WHEN (%s) = 'success' THEN create_time END), 0) as last_success_time,
		COALESCE(SUM(CASE WHEN (%s) = 'success' AND (create_time < ? OR (create_time = ? AND id <= ?)) THEN 1 ELSE 0 END), 0) as success_seq
		FROM top_ups WHERE user_id = ?`, bucket, bucket, bucket, bucket, bucket, bucket))
	row, err := db.QueryOneWithTimeout(5*time.Second, query, rec.CreateTime, rec.CreateTime, rec.ID, rec.UserID)
	if err != nil || row == nil {
		return stats
	}
	stats.TotalOrders = toInt64(row["total_orders"])
	stats.SuccessOrders = toInt64(row["success_orders"])
	stats.SuccessMoney = round2(toFloat64(row["success_money"]))
	stats.PendingOrders = toInt64(row["pending_orders"])
	stats.FirstSuccessTime = toInt64(row["first_success_time"])
	stats.LastSuccessTime = toInt64(row["last_success_time"])
	if rec.StatusBucket == "success" {
		stats.SuccessSeq = toInt64(row["success_seq"])
		stats.IsFirstPayment = stats.SuccessSeq == 1
	}
	return stats
}

// loadTopUpCallbackLogs 在 logs(type=1) 中查找订单入账日志。
// 查询条件 user_id + type + created_at 区间，命中 idx_logs_user_type_created，避免扫描大表。
func loadTopUpCallbackLogs(rec TopUpRecord) []TopUpCallbackLog {
	logs := []TopUpCallbackLog{}
	if rec.UserID <= 0 || rec.CreateTime <= 0 {
		return logs
	}
	anchor := rec.CompleteTime
	var from, to int64
	if anchor > 0 {
		from, to = anchor-180, anchor+900
	} else {
		anchor = rec.CreateTime
		from, to = rec.CreateTime, rec.CreateTime+86400
	}

	db := database.Get()
	query := db.RebindQuery(`SELECT id, created_at, COALESCE(content, '') as content,
		COALESCE(ip, '') as ip, COALESCE(other, '') as other
		FROM logs
		WHERE user_id = ? AND type = 1 AND created_at >= ? AND created_at <= ?
		ORDER BY created_at ASC
		LIMIT 20`)
	rows, err := db.QueryWithTimeout(5*time.Second, query, rec.UserID, from, to)
	if err != nil {
		return logs
	}

	bestIdx := -1
	var bestScore float64 = math.MaxFloat64
	moneyHints := topUpMoneyHints(rec.Money)
	for _, row := range rows {
		l := TopUpCallbackLog{
			ID:        toInt64(row["id"]),
			CreatedAt: toInt64(row["created_at"]),
			Content:   rowString(row["content"]),
			IP:        rowString(row["ip"]),
		}
		l.OffsetSeconds = l.CreatedAt - anchor
		parseTopUpLogOther(rowString(row["other"]), &l)
		l.Kind = classifyTopUpLog(l)
		logs = append(logs, l)

		if l.Kind == "redemption" || l.Kind == "subscription" {
			continue
		}
		score := math.Abs(float64(l.OffsetSeconds))
		for _, hint := range moneyHints {
			if hint != "" && strings.Contains(l.Content, hint) {
				score -= 100000 // 金额命中优先
				break
			}
		}
		if score < bestScore {
			bestScore = score
			bestIdx = len(logs) - 1
		}
	}
	if bestIdx >= 0 {
		logs[bestIdx].BestMatch = true
	}
	return logs
}

func topUpMoneyHints(money float64) []string {
	if money <= 0 {
		return nil
	}
	return []string{
		fmt.Sprintf("%.6f", money), // epay / 补单：%f
		fmt.Sprintf("%.2f", money), // creem / waffo：%.2f
	}
}

func parseTopUpLogOther(raw string, l *TopUpCallbackLog) {
	raw = strings.TrimSpace(raw)
	if raw == "" || raw[0] != '{' {
		return
	}
	var other map[string]interface{}
	if err := json.Unmarshal([]byte(raw), &other); err != nil {
		return
	}
	info, ok := other["admin_info"].(map[string]interface{})
	if !ok {
		return
	}
	l.CallerIP = rowString(info["caller_ip"])
	l.NodeName = rowString(info["node_name"])
	l.ServerIP = rowString(info["server_ip"])
	l.PaymentMethod = rowString(info["payment_method"])
	l.CallbackVia = rowString(info["callback_payment_method"])
	l.Version = rowString(info["version"])
}

func classifyTopUpLog(l TopUpCallbackLog) string {
	switch {
	case l.CallbackVia == "admin" || strings.Contains(l.Content, "补单"):
		return "manual"
	case strings.Contains(l.Content, "兑换码"):
		return "redemption"
	case strings.Contains(l.Content, "订阅") || strings.Contains(strings.ToLower(l.Content), "subscription"):
		return "subscription"
	case strings.Contains(l.Content, "充值"):
		return "topup"
	default:
		return "other"
	}
}

func loadRecentUserTopUps(userID, excludeID int64, limit int) []TopUpRecord {
	out := []TopUpRecord{}
	if userID <= 0 {
		return out
	}
	db := database.Get()
	query := fmt.Sprintf(`SELECT %s FROM top_ups t LEFT JOIN users u ON t.user_id = u.id
		WHERE t.user_id = %s AND t.id <> %s ORDER BY t.create_time DESC LIMIT %d`,
		topUpSelectColumns(), db.Placeholder(1), db.Placeholder(2), limit)
	rows, err := db.DB.Queryx(query, userID, excludeID)
	if err != nil {
		return out
	}
	defer rows.Close()
	now := time.Now().Unix()
	for rows.Next() {
		var rec TopUpRecord
		if err := rows.StructScan(&rec); err != nil {
			continue
		}
		enrichTopUpRecord(&rec, now, defaultPendingAnomalyHours)
		out = append(out, rec)
	}
	return out
}

func rowString(v interface{}) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return t
	case []byte:
		return string(t)
	default:
		s := fmt.Sprintf("%v", t)
		if s == "<nil>" {
			return ""
		}
		return s
	}
}

// maskEmail 脱敏邮箱：ab***@example.com
func maskEmail(email string) string {
	email = strings.TrimSpace(email)
	at := strings.Index(email, "@")
	if at <= 0 {
		return email
	}
	local := email[:at]
	keep := 2
	if len(local) <= 2 {
		keep = 1
	}
	return local[:keep] + "***" + email[at:]
}
