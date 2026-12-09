package service

import (
	"fmt"
	"strings"
	"time"

	"github.com/new-api-tools/backend/internal/database"
)

// topUpRetryWindowSeconds 超时待支付订单之后多久内出现成功充值，视为「放弃后重新支付」
const topUpRetryWindowSeconds int64 = 3600

// markRetriedPendingTopUps 为待支付异常订单标记 RetriedSuccess：
// 同一用户在该订单创建后 1 小时内有另一笔成功充值，说明用户已换单完成支付，
// 并非真正掉单，可降低处理优先级，减少人工排查噪音。
func markRetriedPendingTopUps(items []TopUpAnomalyRecord) {
	userIDs := map[int64]struct{}{}
	var minCreate int64
	for _, it := range items {
		if it.StatusBucket != "pending" || it.UserID <= 0 || it.CreateTime <= 0 {
			continue
		}
		userIDs[it.UserID] = struct{}{}
		if minCreate == 0 || it.CreateTime < minCreate {
			minCreate = it.CreateTime
		}
	}
	if len(userIDs) == 0 {
		return
	}

	ids := make([]string, 0, len(userIDs))
	for id := range userIDs {
		ids = append(ids, fmt.Sprintf("%d", id))
	}

	db := database.Get()
	// user_id 为 int64 字面量，安全内联；top_ups 表规模小，且命中 idx_top_ups_user_id。
	query := db.RebindQuery(fmt.Sprintf(`SELECT id, user_id, create_time FROM top_ups
		WHERE user_id IN (%s) AND create_time >= ? AND (%s) = 'success'`,
		strings.Join(ids, ","), topUpStatusBucketSQL("status")))
	rows, err := db.QueryWithTimeout(5*time.Second, query, minCreate)
	if err != nil {
		return
	}

	type succ struct {
		id         int64
		createTime int64
	}
	byUser := map[int64][]succ{}
	for _, row := range rows {
		uid := toInt64(row["user_id"])
		byUser[uid] = append(byUser[uid], succ{id: toInt64(row["id"]), createTime: toInt64(row["create_time"])})
	}

	for i := range items {
		it := &items[i]
		if it.StatusBucket != "pending" {
			continue
		}
		for _, s := range byUser[it.UserID] {
			if s.id != it.ID && s.createTime >= it.CreateTime && s.createTime-it.CreateTime <= topUpRetryWindowSeconds {
				it.RetriedSuccess = true
				break
			}
		}
	}
}

// topUpAnomalySeverity 给异常订单分级，便于巡检时优先处理真正风险：
//   - high：时序/金额/额度/状态未知等数据一致性问题；或滞留超 24h 且未重拍的待支付单
//   - low：已重新支付成功的待支付单
//   - medium：其余超时待支付等
func topUpAnomalySeverity(it TopUpAnomalyRecord) string {
	for _, r := range it.AnomalyReasons {
		switch r {
		case "完成早于创建", "金额异常", "额度异常", "未知状态", "空交易号":
			return "high"
		}
	}
	if it.RetriedSuccess {
		return "low"
	}
	if it.StatusBucket == "pending" && it.AgeHours >= 24 {
		return "high"
	}
	return "medium"
}
