package service

import (
	"fmt"
	"hash/fnv"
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
