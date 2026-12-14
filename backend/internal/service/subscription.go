package service

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/new-api-tools/backend/internal/database"
)

// SubscriptionService provides read-only analytics and auditing for NewAPI's
// subscription_plans, subscription_orders, and user_subscriptions tables.
type SubscriptionService struct {
	db *database.Manager
}

func NewSubscriptionService() *SubscriptionService {
	return &SubscriptionService{db: database.Get()}
}

func isPaidSubscriptionOrderStatus(st string) bool {
	s := strings.ToLower(strings.TrimSpace(st))
	return s == "success" || s == "completed" || s == "paid"
}

// GetOverview returns high-level KPIs across plans, orders, and active user subscriptions.
func (s *SubscriptionService) GetOverview(days int) (map[string]interface{}, error) {
	caps := DetectSchemaCapabilities(s.db, s.db)
	if !caps.Subscriptions {
		return map[string]interface{}{
			"supported": false,
		}, nil
	}
	if days <= 0 {
		days = 30
	}
	now := time.Now().Unix()
	windowStart := now - int64(days)*86400

	planRow, err := s.db.QueryOne(`
		SELECT COUNT(*) as total_plans,
			COALESCE(SUM(CASE WHEN enabled = true THEN 1 ELSE 0 END), 0) as enabled_plans
		FROM subscription_plans`)
	if err != nil {
		// SQLite / MySQL integer boolean fallback
		planRow, err = s.db.QueryOne(`
			SELECT COUNT(*) as total_plans,
				COALESCE(SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END), 0) as enabled_plans
			FROM subscription_plans`)
		if err != nil {
			return nil, err
		}
	}

	subRow, err := s.db.QueryOne(
		s.db.RebindQuery(`
			SELECT
				COUNT(*) as total_subscriptions,
				COALESCE(SUM(CASE WHEN status = 'active' AND (end_time = 0 OR end_time > ?) THEN 1 ELSE 0 END), 0) as active_subscriptions,
				COALESCE(SUM(CASE WHEN status = 'expired' OR (status = 'active' AND end_time > 0 AND end_time <= ?) THEN 1 ELSE 0 END), 0) as expired_subscriptions,
				COALESCE(SUM(CASE WHEN status = 'active' AND (end_time = 0 OR end_time > ?) THEN amount_total ELSE 0 END), 0) as active_quota_total,
				COALESCE(SUM(CASE WHEN status = 'active' AND (end_time = 0 OR end_time > ?) THEN amount_used ELSE 0 END), 0) as active_quota_used
			FROM user_subscriptions`),
		now, now, now, now,
	)
	if err != nil {
		return nil, err
	}

	orderRow, err := s.db.QueryOne(
		s.db.RebindQuery(`
			SELECT
				COUNT(*) as total_orders,
				COALESCE(SUM(CASE WHEN LOWER(COALESCE(status,'')) IN ('success','completed','paid') THEN 1 ELSE 0 END), 0) as paid_orders,
				COALESCE(SUM(CASE WHEN LOWER(COALESCE(status,'')) = 'pending' THEN 1 ELSE 0 END), 0) as pending_orders,
				COALESCE(SUM(CASE WHEN LOWER(COALESCE(status,'')) IN ('failed','canceled','cancelled','expired') THEN 1 ELSE 0 END), 0) as failed_orders,
				COALESCE(SUM(CASE WHEN LOWER(COALESCE(status,'')) IN ('success','completed','paid') THEN money ELSE 0 END), 0) as total_revenue,
				COALESCE(SUM(CASE WHEN create_time >= ? AND LOWER(COALESCE(status,'')) IN ('success','completed','paid') THEN money ELSE 0 END), 0) as window_revenue,
				COALESCE(SUM(CASE WHEN create_time >= ? AND LOWER(COALESCE(status,'')) IN ('success','completed','paid') THEN 1 ELSE 0 END), 0) as window_paid_orders
			FROM subscription_orders`),
		windowStart, windowStart,
	)
	if err != nil {
		return nil, err
	}

	totalOrders := toInt64(mapValue(orderRow, "total_orders"))
	paidOrders := toInt64(mapValue(orderRow, "paid_orders"))
	convRate := 0.0
	if totalOrders > 0 {
		convRate = math.Round((float64(paidOrders)/float64(totalOrders))*1000) / 10
	}

	return map[string]interface{}{
		"supported":             true,
		"window_days":           days,
		"total_plans":           toInt64(mapValue(planRow, "total_plans")),
		"enabled_plans":         toInt64(mapValue(planRow, "enabled_plans")),
		"total_subscriptions":   toInt64(mapValue(subRow, "total_subscriptions")),
		"active_subscriptions":  toInt64(mapValue(subRow, "active_subscriptions")),
		"expired_subscriptions": toInt64(mapValue(subRow, "expired_subscriptions")),
		"active_quota_total":    toInt64(mapValue(subRow, "active_quota_total")),
		"active_quota_used":     toInt64(mapValue(subRow, "active_quota_used")),
		"total_orders":          totalOrders,
		"paid_orders":           paidOrders,
		"pending_orders":        toInt64(mapValue(orderRow, "pending_orders")),
		"failed_orders":         toInt64(mapValue(orderRow, "failed_orders")),
		"conversion_rate":       convRate,
		"total_revenue":         math.Round(toFloat64(mapValue(orderRow, "total_revenue"))*100) / 100,
		"window_revenue":        math.Round(toFloat64(mapValue(orderRow, "window_revenue"))*100) / 100,
		"window_paid_orders":    toInt64(mapValue(orderRow, "window_paid_orders")),
	}, nil
}

// ListPlans lists all subscription plans enriched with subscriber & revenue stats.
func (s *SubscriptionService) ListPlans() (map[string]interface{}, error) {
	caps := DetectSchemaCapabilities(s.db, s.db)
	if !caps.Subscriptions {
		return map[string]interface{}{
			"supported": false,
			"items":     []map[string]interface{}{},
		}, nil
	}

	hasBalancePay := safeColumnExists(s.db, "subscription_plans", "allow_balance_pay")
	hasDowngrade := safeColumnExists(s.db, "subscription_plans", "downgrade_group")

	extraCols := ""
	if hasBalancePay {
		extraCols += ", allow_balance_pay"
	}
	if hasDowngrade {
		extraCols += ", COALESCE(downgrade_group, '') as downgrade_group"
	}

	now := time.Now().Unix()
	rows, err := s.db.Query(fmt.Sprintf(`
		SELECT p.id,
			COALESCE(p.title, '') as title,
			COALESCE(p.subtitle, '') as subtitle,
			COALESCE(p.price_amount, 0) as price_amount,
			COALESCE(p.currency, 'USD') as currency,
			COALESCE(p.duration_unit, 'month') as duration_unit,
			COALESCE(p.duration_value, 1) as duration_value,
			p.enabled,
			COALESCE(p.sort_order, 0) as sort_order,
			COALESCE(p.upgrade_group, '') as upgrade_group,
			COALESCE(p.total_amount, 0) as total_amount,
			COALESCE(p.quota_reset_period, 'never') as quota_reset_period,
			COALESCE(p.max_purchase_per_user, 0) as max_purchase_per_user
			%s
		FROM subscription_plans p
		ORDER BY p.sort_order DESC, p.id ASC`, extraCols))
	if err != nil {
		return nil, err
	}

	// Active subscribers per plan
	activeRows, _ := s.db.Query(
		s.db.RebindQuery(`
			SELECT plan_id, COUNT(*) as cnt
			FROM user_subscriptions
			WHERE status = 'active' AND (end_time = 0 OR end_time > ?)
			GROUP BY plan_id`),
		now,
	)
	activeMap := make(map[int64]int64)
	for _, ar := range activeRows {
		activeMap[toInt64(ar["plan_id"])] = toInt64(ar["cnt"])
	}

	// Paid orders & revenue per plan
	revRows, _ := s.db.Query(`
		SELECT plan_id,
			COUNT(*) as paid_orders,
			COALESCE(SUM(money), 0) as revenue
		FROM subscription_orders
		WHERE LOWER(COALESCE(status,'')) IN ('success','completed','paid')
		GROUP BY plan_id`)
	paidMap := make(map[int64]int64)
	revMap := make(map[int64]float64)
	for _, rr := range revRows {
		pid := toInt64(rr["plan_id"])
		paidMap[pid] = toInt64(rr["paid_orders"])
		revMap[pid] = math.Round(toFloat64(rr["revenue"])*100) / 100
	}

	items := make([]map[string]interface{}, 0, len(rows))
	for _, r := range rows {
		pid := toInt64(r["id"])
		enabled := false
		switch v := r["enabled"].(type) {
		case bool:
			enabled = v
		default:
			sVal := strings.ToLower(fmt.Sprintf("%v", v))
			enabled = sVal == "true" || sVal == "1" || sVal == "t"
		}

		item := map[string]interface{}{
			"id":                    pid,
			"title":                 r["title"],
			"subtitle":              r["subtitle"],
			"price_amount":          toFloat64(r["price_amount"]),
			"currency":              r["currency"],
			"duration_unit":         r["duration_unit"],
			"duration_value":        toInt64(r["duration_value"]),
			"enabled":               enabled,
			"upgrade_group":         r["upgrade_group"],
			"downgrade_group":       r["downgrade_group"],
			"total_amount":          toInt64(r["total_amount"]),
			"quota_reset_period":    r["quota_reset_period"],
			"max_purchase_per_user": toInt64(r["max_purchase_per_user"]),
			"active_subscribers":    activeMap[pid],
			"paid_orders":           paidMap[pid],
			"total_revenue":         revMap[pid],
		}
		if hasBalancePay && r["allow_balance_pay"] != nil {
			sVal := strings.ToLower(fmt.Sprintf("%v", r["allow_balance_pay"]))
			item["allow_balance_pay"] = sVal == "true" || sVal == "1" || sVal == "t"
		}
		items = append(items, item)
	}

	return map[string]interface{}{
		"supported": true,
		"items":     items,
	}, nil
}

type SubscriptionOrderParams struct {
	Page          int
	PageSize      int
	Status        string
	PlanID        int64
	PaymentMethod string
	Search        string
}

// ListOrders lists paginated subscription_orders joined with username & plan title.
func (s *SubscriptionService) ListOrders(params SubscriptionOrderParams) (map[string]interface{}, error) {
	caps := DetectSchemaCapabilities(s.db, s.db)
	if !caps.Subscriptions {
		return map[string]interface{}{
			"supported":   false,
			"items":       []map[string]interface{}{},
			"total":       0,
			"page":        1,
			"page_size":   20,
			"total_pages": 0,
		}, nil
	}

	if params.Page < 1 {
		params.Page = 1
	}
	if params.PageSize < 1 || params.PageSize > 100 {
		params.PageSize = 20
	}

	var conditions []string
	var args []interface{}

	if params.PlanID > 0 {
		conditions = append(conditions, "o.plan_id = ?")
		args = append(args, params.PlanID)
	}
	// 支持逗号分隔多选（如「全部 USDT」= usdt,usdt.trc20,usdt.bep20）
	if methods := splitFilterValues(params.PaymentMethod, maxPaymentMethodFilterValues); len(methods) == 1 {
		conditions = append(conditions, "o.payment_method = ?")
		args = append(args, methods[0])
	} else if len(methods) > 1 {
		conditions = append(conditions, "o.payment_method IN (?"+strings.Repeat(", ?", len(methods)-1)+")")
		for _, m := range methods {
			args = append(args, m)
		}
	}
	switch strings.ToLower(strings.TrimSpace(params.Status)) {
	case "paid", "success":
		conditions = append(conditions, "LOWER(COALESCE(o.status,'')) IN ('success','completed','paid')")
	case "pending":
		conditions = append(conditions, "LOWER(COALESCE(o.status,'')) = 'pending'")
	case "failed":
		conditions = append(conditions, "LOWER(COALESCE(o.status,'')) IN ('failed','canceled','cancelled','expired')")
	}

	if q := strings.TrimSpace(params.Search); q != "" {
		if uid, err := strconv.ParseInt(q, 10, 64); err == nil && uid > 0 {
			conditions = append(conditions, "(o.user_id = ? OR COALESCE(o.trade_no,'') LIKE ?)")
			args = append(args, uid, "%"+q+"%")
		} else {
			like := "%" + q + "%"
			conditions = append(conditions, "(COALESCE(u.username,'') LIKE ? OR COALESCE(o.trade_no,'') LIKE ?)")
			args = append(args, like, like)
		}
	}

	where := "1=1"
	if len(conditions) > 0 {
		where = strings.Join(conditions, " AND ")
	}

	countRow, err := s.db.QueryOne(
		s.db.RebindQuery(fmt.Sprintf(`
			SELECT COUNT(*) as cnt
			FROM subscription_orders o
			LEFT JOIN users u ON u.id = o.user_id
			WHERE %s`, where)),
		args...,
	)
	if err != nil {
		return nil, err
	}
	total := toInt64(mapValue(countRow, "cnt"))
	totalPages := (total + int64(params.PageSize) - 1) / int64(params.PageSize)
	if totalPages < 1 {
		totalPages = 1
	}

	offset := (params.Page - 1) * params.PageSize
	queryArgs := append(append([]interface{}{}, args...), params.PageSize, offset)

	rows, err := s.db.Query(
		s.db.RebindQuery(fmt.Sprintf(`
			SELECT o.id,
				o.user_id,
				COALESCE(u.username, '') as username,
				o.plan_id,
				COALESCE(p.title, '') as plan_title,
				COALESCE(p.currency, 'USD') as currency,
				COALESCE(o.money, 0) as money,
				COALESCE(o.trade_no, '') as trade_no,
				COALESCE(o.payment_method, '') as payment_method,
				COALESCE(o.payment_provider, '') as payment_provider,
				COALESCE(o.status, '') as status,
				COALESCE(o.create_time, 0) as create_time,
				COALESCE(o.complete_time, 0) as complete_time
			FROM subscription_orders o
			LEFT JOIN users u ON u.id = o.user_id
			LEFT JOIN subscription_plans p ON p.id = o.plan_id
			WHERE %s
			ORDER BY o.create_time DESC, o.id DESC
			LIMIT ? OFFSET ?`, where)),
		queryArgs...,
	)
	if err != nil {
		return nil, err
	}

	items := make([]map[string]interface{}, 0, len(rows))
	for _, r := range rows {
		rawSt := fmt.Sprintf("%v", r["status"])
		bucket := "other"
		if isPaidSubscriptionOrderStatus(rawSt) {
			bucket = "paid"
		} else if strings.EqualFold(rawSt, "pending") {
			bucket = "pending"
		} else if rawSt != "" {
			bucket = "failed"
		}
		r["money"] = math.Round(toFloat64(r["money"])*100) / 100
		r["status_bucket"] = bucket
		items = append(items, r)
	}

	return map[string]interface{}{
		"supported":   true,
		"items":       items,
		"total":       total,
		"page":        params.Page,
		"page_size":   params.PageSize,
		"total_pages": totalPages,
	}, nil
}

// ListOrderPaymentMethods returns distinct non-empty payment_method values of subscription_orders.
func (s *SubscriptionService) ListOrderPaymentMethods() ([]string, error) {
	caps := DetectSchemaCapabilities(s.db, s.db)
	if !caps.Subscriptions {
		return []string{}, nil
	}
	rows, err := s.db.Query(`
		SELECT DISTINCT payment_method
		FROM subscription_orders
		WHERE payment_method IS NOT NULL AND payment_method <> ''
		ORDER BY payment_method`)
	if err != nil {
		return nil, err
	}
	methods := make([]string, 0, len(rows))
	for _, r := range rows {
		if m := strings.TrimSpace(fmt.Sprintf("%v", r["payment_method"])); m != "" {
			methods = append(methods, m)
		}
	}
	return methods, nil
}

type UserSubscriptionParams struct {
	Page     int
	PageSize int
	Status   string // "active", "expired", "cancelled", ""
	PlanID   int64
	Search   string
}

// ListUserSubscriptions lists paginated user_subscriptions with quota consumption ratios.
func (s *SubscriptionService) ListUserSubscriptions(params UserSubscriptionParams) (map[string]interface{}, error) {
	caps := DetectSchemaCapabilities(s.db, s.db)
	if !caps.Subscriptions {
		return map[string]interface{}{
			"supported":   false,
			"items":       []map[string]interface{}{},
			"total":       0,
			"page":        1,
			"page_size":   20,
			"total_pages": 0,
		}, nil
	}

	if params.Page < 1 {
		params.Page = 1
	}
	if params.PageSize < 1 || params.PageSize > 100 {
		params.PageSize = 20
	}

	now := time.Now().Unix()
	var conditions []string
	var args []interface{}

	if params.PlanID > 0 {
		conditions = append(conditions, "us.plan_id = ?")
		args = append(args, params.PlanID)
	}
	switch strings.ToLower(strings.TrimSpace(params.Status)) {
	case "active":
		conditions = append(conditions, "(us.status = 'active' AND (us.end_time = 0 OR us.end_time > ?))")
		args = append(args, now)
	case "expired":
		conditions = append(conditions, "(us.status = 'expired' OR (us.status = 'active' AND us.end_time > 0 AND us.end_time <= ?))")
		args = append(args, now)
	case "cancelled", "canceled":
		conditions = append(conditions, "LOWER(COALESCE(us.status,'')) IN ('cancelled','canceled','refunded')")
	}

	if q := strings.TrimSpace(params.Search); q != "" {
		if uid, err := strconv.ParseInt(q, 10, 64); err == nil && uid > 0 {
			conditions = append(conditions, "us.user_id = ?")
			args = append(args, uid)
		} else {
			conditions = append(conditions, "COALESCE(u.username,'') LIKE ?")
			args = append(args, "%"+q+"%")
		}
	}

	where := "1=1"
	if len(conditions) > 0 {
		where = strings.Join(conditions, " AND ")
	}

	countRow, err := s.db.QueryOne(
		s.db.RebindQuery(fmt.Sprintf(`
			SELECT COUNT(*) as cnt
			FROM user_subscriptions us
			LEFT JOIN users u ON u.id = us.user_id
			WHERE %s`, where)),
		args...,
	)
	if err != nil {
		return nil, err
	}
	total := toInt64(mapValue(countRow, "cnt"))
	totalPages := (total + int64(params.PageSize) - 1) / int64(params.PageSize)
	if totalPages < 1 {
		totalPages = 1
	}

	hasDowngrade := safeColumnExists(s.db, "user_subscriptions", "downgrade_group")
	downgradeExpr := "'' as downgrade_group"
	if hasDowngrade {
		downgradeExpr = "COALESCE(us.downgrade_group, '') as downgrade_group"
	}

	offset := (params.Page - 1) * params.PageSize
	queryArgs := append(append([]interface{}{}, args...), params.PageSize, offset)

	rows, err := s.db.Query(
		s.db.RebindQuery(fmt.Sprintf(`
			SELECT us.id,
				us.user_id,
				COALESCE(u.username, '') as username,
				us.plan_id,
				COALESCE(p.title, '') as plan_title,
				COALESCE(us.amount_total, 0) as amount_total,
				COALESCE(us.amount_used, 0) as amount_used,
				COALESCE(us.start_time, 0) as start_time,
				COALESCE(us.end_time, 0) as end_time,
				COALESCE(us.status, '') as status,
				COALESCE(us.source, '') as source,
				COALESCE(us.next_reset_time, 0) as next_reset_time,
				COALESCE(us.upgrade_group, '') as upgrade_group,
				COALESCE(us.prev_user_group, '') as prev_user_group,
				%s
			FROM user_subscriptions us
			LEFT JOIN users u ON u.id = us.user_id
			LEFT JOIN subscription_plans p ON p.id = us.plan_id
			WHERE %s
			ORDER BY us.id DESC
			LIMIT ? OFFSET ?`, downgradeExpr, where)),
		queryArgs...,
	)
	if err != nil {
		return nil, err
	}

	items := make([]map[string]interface{}, 0, len(rows))
	for _, r := range rows {
		amtTotal := toInt64(r["amount_total"])
		amtUsed := toInt64(r["amount_used"])
		endTime := toInt64(r["end_time"])
		st := fmt.Sprintf("%v", r["status"])
		if st == "active" && endTime > 0 && endTime <= now {
			st = "expired"
		}
		pct := 0.0
		if amtTotal > 0 {
			pct = math.Round((float64(amtUsed)/float64(amtTotal))*1000) / 10
			if pct > 100 {
				pct = 100
			}
		}
		r["effective_status"] = st
		r["usage_percent"] = pct
		items = append(items, r)
	}

	return map[string]interface{}{
		"supported":   true,
		"items":       items,
		"total":       total,
		"page":        params.Page,
		"page_size":   params.PageSize,
		"total_pages": totalPages,
	}, nil
}

// GetOrderTrends returns daily subscription order count and paid revenue over the last N days.
func (s *SubscriptionService) GetOrderTrends(days int) (map[string]interface{}, error) {
	caps := DetectSchemaCapabilities(s.db, s.db)
	if !caps.Subscriptions {
		return map[string]interface{}{
			"supported": false,
			"points":    []map[string]interface{}{},
		}, nil
	}
	if days <= 0 || days > 180 {
		days = 30
	}

	now := time.Now()
	startTime := now.AddDate(0, 0, -days+1)
	startDayUnix := time.Date(startTime.Year(), startTime.Month(), startTime.Day(), 0, 0, 0, 0, now.Location()).Unix()

	rows, err := s.db.Query(
		s.db.RebindQuery(`
			SELECT create_time, COALESCE(status, '') as status, COALESCE(money, 0) as money
			FROM subscription_orders
			WHERE create_time >= ?
			ORDER BY create_time ASC`),
		startDayUnix,
	)
	if err != nil {
		return nil, err
	}

	type dayBucket struct {
		date        string
		totalOrders int64
		paidOrders  int64
		revenue     float64
	}
	buckets := make(map[string]*dayBucket, days)
	orderedDates := make([]string, 0, days)
	for i := 0; i < days; i++ {
		d := startTime.AddDate(0, 0, i).Format("2006-01-02")
		buckets[d] = &dayBucket{date: d}
		orderedDates = append(orderedDates, d)
	}

	for _, r := range rows {
		ts := toInt64(r["create_time"])
		if ts <= 0 {
			continue
		}
		d := time.Unix(ts, 0).In(now.Location()).Format("2006-01-02")
		b, ok := buckets[d]
		if !ok {
			continue
		}
		b.totalOrders++
		if isPaidSubscriptionOrderStatus(fmt.Sprintf("%v", r["status"])) {
			b.paidOrders++
			b.revenue += toFloat64(r["money"])
		}
	}

	points := make([]map[string]interface{}, 0, len(orderedDates))
	for _, d := range orderedDates {
		b := buckets[d]
		points = append(points, map[string]interface{}{
			"date":         b.date,
			"total_orders": b.totalOrders,
			"paid_orders":  b.paidOrders,
			"revenue":      math.Round(b.revenue*100) / 100,
		})
	}

	return map[string]interface{}{
		"supported": true,
		"days":      days,
		"points":    points,
	}, nil
}
