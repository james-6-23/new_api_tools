package service

import (
	"fmt"
	"hash/fnv"
	"math"
	"strconv"
	"strings"

	"github.com/new-api-tools/backend/internal/util"
)

// topUpWhitelistSQL 返回 " AND <col> NOT IN (1,2,3)"，无白名单时返回空串。
//
// 白名单 ID 均为 int64，直接以字面量内联（不存在注入风险），这样可以无缝拼进
// 已经使用 ? 占位符 + RebindQuery 的分析类 SQL，而不用调整参数顺序。
// 与 /api/top-ups 列表、/statistics 的「默认排除面板白名单用户」口径保持一致，
// 避免管理员测试充值污染趋势、ARPPU、Top 用户排行、渠道健康度等分析数据。
func topUpWhitelistSQL(column string) string {
	ids := ResolvedPanelWhitelistIDs()
	if len(ids) == 0 {
		return ""
	}
	parts := make([]string, len(ids))
	for i, id := range ids {
		parts[i] = strconv.FormatInt(id, 10)
	}
	return fmt.Sprintf(" AND %s NOT IN (%s)", column, strings.Join(parts, ","))
}

// topUpWhitelistCacheTag 返回白名单指纹，编入分析类缓存键：
// 白名单变更后旧缓存自动失效，不会继续展示含测试用户的旧数据。
func topUpWhitelistCacheTag() string {
	ids := ResolvedPanelWhitelistIDs()
	if len(ids) == 0 {
		return "wl0"
	}
	h := fnv.New32a()
	for _, id := range ids {
		_, _ = h.Write([]byte(strconv.FormatInt(id, 10)))
		_, _ = h.Write([]byte{','})
	}
	return fmt.Sprintf("wl%x", h.Sum32())
}

// topUpMaxSaneAmount 是 top_ups.amount 的合理上限（不含）。
//
// 上游 NewAPI 的用户额度以 int32 为上限（common.MaxQuota = math.MaxInt32），且下单时会拒绝
// 入账额度 >= MaxQuota 的订单；而任何渠道下入账额度都 >= amount（USD 模式 amount×QuotaPerUnit，
// Tokens 模式 ≈ amount，Creem 的 amount 本身就是 raw quota）。因此 amount >= MaxInt32 的订单
// 不可能被正常入账，只可能来自旧版本缺少校验时的溢出试探（如 amount = MaxInt64）。
// 这类订单的 SUM 会撑爆 int64、把金额统计带偏，所以统计时一律剔除，并在列表/巡检中标为「额度异常」。
const topUpMaxSaneAmount int64 = math.MaxInt32

// topUpAmountOutOfRange 判断单笔订单 amount 是否超出合理上限。
func topUpAmountOutOfRange(amount int64) bool {
	return amount >= topUpMaxSaneAmount
}

// topUpAmountOutOfRangeSQL 返回「amount 超出合理上限」的 SQL 条件。alias 为表别名（如 "t"），可为空。
func topUpAmountOutOfRangeSQL(alias string) string {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	return fmt.Sprintf("COALESCE(%samount, 0) >= %d", prefix, topUpMaxSaneAmount)
}

// topUpSaneAmountSQL 返回 " AND <amount 在合理范围内>"，用法与 topUpWhitelistSQL 相同，
// 直接拼到分析类 SQL 的 WHERE 末尾，剔除溢出试探订单。
func topUpSaneAmountSQL(alias string) string {
	return " AND NOT (" + topUpAmountOutOfRangeSQL(alias) + ")"
}

// topUpCreditedUSDSQL 是 topUpCreditedUSD 的 SQL 版本，用于聚合统计。alias 为表别名（如 "t"）。
func topUpCreditedUSDSQL(alias string) string {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	providerExpr := topUpPaymentProviderExpr(alias)
	key := fmt.Sprintf("LOWER(COALESCE(NULLIF(%s, ''), %spayment_method, ''))", providerExpr, prefix)
	return fmt.Sprintf(`(CASE %s
		WHEN 'creem' THEN COALESCE(%samount, 0) / %d.0
		WHEN 'stripe' THEN COALESCE(%smoney, 0)
		ELSE COALESCE(%samount, 0) END)`, key, prefix, util.TokensPerUSD, prefix, prefix)
}

// topUpCreditedUSD 根据支付渠道把 top_ups 的 amount/money 归一为「实际入账 USD 额度」。
//
// 依据上游 new-api/model/topup.go 的入账逻辑：
//   - epay / waffo / waffo_pancake / 手动补单：quota = amount × QuotaPerUnit → amount 即 USD
//   - stripe：quota = money × QuotaPerUnit → money 即入账 USD
//   - creem：quota = amount（amount 本身就是 raw quota）→ 需 ÷ 500000
//
// 老版本库没有 payment_provider 列（或为空）时，退化用 payment_method 判断。
func topUpCreditedUSD(provider, method string, amount int64, money float64) float64 {
	key := strings.ToLower(strings.TrimSpace(provider))
	if key == "" {
		key = strings.ToLower(strings.TrimSpace(method))
	}
	switch key {
	case "creem":
		return round2(float64(amount) / float64(util.TokensPerUSD))
	case "stripe":
		return round2(money)
	default:
		return float64(amount)
	}
}
