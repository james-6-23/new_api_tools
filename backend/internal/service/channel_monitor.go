package service

import (
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/new-api-tools/backend/internal/database"
)

// ChannelMonitorService 渠道健康监控：余额/性能/错误率/能力矩阵。
// 只读 channels/abilities/logs 表；绝不查询 channels.key（渠道密钥）。
type ChannelMonitorService struct {
	db    *database.Manager
	logDB *database.Manager
}

func NewChannelMonitorService() *ChannelMonitorService {
	return &ChannelMonitorService{db: database.Get(), logDB: database.GetLog()}
}

// GetChannelOverview 返回全部渠道的运营字段（不含密钥）
func (s *ChannelMonitorService) GetChannelOverview() ([]map[string]interface{}, error) {
	groupCol := s.db.QuoteIdentifier("group")
	query := fmt.Sprintf(`
		SELECT id, COALESCE(name, '') as name, type, status,
			COALESCE(priority, 0) as priority,
			COALESCE(weight, 0) as weight,
			COALESCE(balance, 0) as balance,
			COALESCE(balance_updated_time, 0) as balance_updated_time,
			COALESCE(response_time, 0) as response_time,
			COALESCE(test_time, 0) as test_time,
			COALESCE(used_quota, 0) as used_quota,
			COALESCE(%s, '') as channel_group,
			COALESCE(tag, '') as tag,
			COALESCE(models, '') as models,
			COALESCE(created_time, 0) as created_time
		FROM channels
		ORDER BY status ASC, priority DESC, id ASC`, groupCol)

	rows, err := s.db.Query(query)
	if err != nil {
		return nil, err
	}

	items := make([]map[string]interface{}, 0, len(rows))
	for _, row := range rows {
		// models 是逗号分隔文本，只返回数量，避免超长响应
		modelsStr := fmt.Sprintf("%v", row["models"])
		modelCount := 0
		if modelsStr != "" {
			modelCount = len(strings.Split(modelsStr, ","))
		}
		items = append(items, map[string]interface{}{
			"id":                   row["id"],
			"name":                 row["name"],
			"type":                 row["type"],
			"status":               row["status"],
			"priority":             row["priority"],
			"weight":               row["weight"],
			"balance":              row["balance"],
			"balance_updated_time": row["balance_updated_time"],
			"response_time":        row["response_time"],
			"test_time":            row["test_time"],
			"used_quota":           row["used_quota"],
			"group":                row["channel_group"],
			"tag":                  row["tag"],
			"model_count":          modelCount,
			"created_time":         row["created_time"],
		})
	}
	return items, nil
}

// GetChannelLogStats 按渠道统计窗口期内的请求量/错误率/平均耗时
func (s *ChannelMonitorService) GetChannelLogStats(hours int) ([]map[string]interface{}, error) {
	if hours <= 0 || hours > 24*30 {
		hours = 24
	}
	windowStart := time.Now().Unix() - int64(hours)*3600

	query := s.logDB.RebindQuery(`
		SELECT channel_id,
			COUNT(*) as total,
			SUM(CASE WHEN type = 5 THEN 1 ELSE 0 END) as errors,
			AVG(CASE WHEN type = 2 THEN use_time END) as avg_use_time
		FROM logs
		WHERE created_at >= ? AND type IN (2, 5)
		GROUP BY channel_id`)

	rows, err := s.logDB.Query(query, windowStart)
	if err != nil {
		return nil, err
	}
	if rows == nil {
		rows = []map[string]interface{}{}
	}
	return rows, nil
}

// AbilityMatrix 渠道能力矩阵 + 单点模型（仅一个启用渠道支撑的模型）
func (s *ChannelMonitorService) GetAbilityMatrix() (map[string]interface{}, error) {
	groupCol := s.db.QuoteIdentifier("group")
	query := fmt.Sprintf(`
		SELECT a.%s as ability_group, a.model, a.channel_id, a.enabled,
			COALESCE(a.priority, 0) as priority,
			COALESCE(c.name, '') as channel_name
		FROM abilities a
		LEFT JOIN channels c ON c.id = a.channel_id
		ORDER BY a.model ASC, a.%s ASC`, groupCol, groupCol)

	rows, err := s.db.Query(query)
	if err != nil {
		return nil, err
	}

	// 单点模型：启用状态下仅由 1 个渠道支撑
	channelsByModel := make(map[string]map[int64]bool)
	for _, row := range rows {
		enabled := fmt.Sprintf("%v", row["enabled"])
		if enabled != "true" && enabled != "1" {
			continue
		}
		model := fmt.Sprintf("%v", row["model"])
		if channelsByModel[model] == nil {
			channelsByModel[model] = make(map[int64]bool)
		}
		channelsByModel[model][toInt64(row["channel_id"])] = true
	}
	singlePoint := buildSinglePointModels(rows, channelsByModel)

	if rows == nil {
		rows = []map[string]interface{}{}
	}
	return map[string]interface{}{
		"abilities":           rows,
		"single_point_models": singlePoint,
	}, nil
}

// buildSinglePointModels 把 abilities 行（每个 分组×模型×渠道 一行）聚合为
// 每个单点模型一条记录，并列出该模型在唯一支撑渠道上所属的全部分组，
// 避免同一 模型→渠道 因多分组而重复出现。结果按渠道名、模型名排序。
func buildSinglePointModels(rows []map[string]interface{}, channelsByModel map[string]map[int64]bool) []map[string]interface{} {
	type entry struct {
		model       string
		channelID   int64
		channelName string
		groups      map[string]bool
	}
	byModel := make(map[string]*entry)
	for _, row := range rows {
		enabled := fmt.Sprintf("%v", row["enabled"])
		if enabled != "true" && enabled != "1" {
			continue
		}
		model := fmt.Sprintf("%v", row["model"])
		if len(channelsByModel[model]) != 1 {
			continue
		}
		e := byModel[model]
		if e == nil {
			name := ""
			if row["channel_name"] != nil {
				name = fmt.Sprintf("%v", row["channel_name"])
			}
			e = &entry{model: model, channelID: toInt64(row["channel_id"]), channelName: name, groups: make(map[string]bool)}
			byModel[model] = e
		}
		if g := row["ability_group"]; g != nil {
			if gs := fmt.Sprintf("%v", g); gs != "" {
				e.groups[gs] = true
			}
		}
	}

	entries := make([]*entry, 0, len(byModel))
	for _, e := range byModel {
		entries = append(entries, e)
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].channelName != entries[j].channelName {
			return entries[i].channelName < entries[j].channelName
		}
		if entries[i].channelID != entries[j].channelID {
			return entries[i].channelID < entries[j].channelID
		}
		return entries[i].model < entries[j].model
	})

	result := make([]map[string]interface{}, 0, len(entries))
	for _, e := range entries {
		groups := make([]string, 0, len(e.groups))
		for g := range e.groups {
			groups = append(groups, g)
		}
		sort.Strings(groups)
		result = append(result, map[string]interface{}{
			"model":        e.model,
			"channel_id":   e.channelID,
			"channel_name": e.channelName,
			"groups":       groups,
		})
	}
	return result
}

// GetModelHealth 按模型统计窗口期内错误率/空回复率/耗时分布
func (s *ChannelMonitorService) GetModelHealth(hours int) ([]map[string]interface{}, error) {
	if hours <= 0 || hours > 24*30 {
		hours = 24
	}
	windowStart := time.Now().Unix() - int64(hours)*3600

	// 耗时分桶（秒），跨库兼容（不用 percentile_cont，MySQL 没有）
	query := s.logDB.RebindQuery(`
		SELECT model_name,
			COUNT(*) as total,
			SUM(CASE WHEN type = 5 THEN 1 ELSE 0 END) as errors,
			SUM(CASE WHEN type = 2 AND completion_tokens = 0 THEN 1 ELSE 0 END) as empty_count,
			AVG(CASE WHEN type = 2 THEN use_time END) as avg_use_time,
			MAX(CASE WHEN type = 2 THEN use_time END) as max_use_time,
			SUM(CASE WHEN type = 2 AND use_time < 3 THEN 1 ELSE 0 END) as bucket_fast,
			SUM(CASE WHEN type = 2 AND use_time >= 3 AND use_time < 10 THEN 1 ELSE 0 END) as bucket_mid,
			SUM(CASE WHEN type = 2 AND use_time >= 10 AND use_time < 30 THEN 1 ELSE 0 END) as bucket_slow,
			SUM(CASE WHEN type = 2 AND use_time >= 30 THEN 1 ELSE 0 END) as bucket_very_slow
		FROM logs
		WHERE created_at >= ? AND type IN (2, 5)
		GROUP BY model_name
		ORDER BY total DESC
		LIMIT 100`)

	rows, err := s.logDB.Query(query, windowStart)
	if err != nil {
		return nil, err
	}
	if rows == nil {
		rows = []map[string]interface{}{}
	}
	return rows, nil
}

// errorCategory 对错误内容做关键字归类
func errorCategory(content string) string {
	c := strings.ToLower(content)
	switch {
	case strings.Contains(c, "429") || strings.Contains(c, "rate limit") || strings.Contains(c, "too many"):
		return "rate_limit"
	case strings.Contains(c, "401") || strings.Contains(c, "403") || strings.Contains(c, "unauthorized") ||
		strings.Contains(c, "api key") || strings.Contains(c, "无效") || strings.Contains(c, "invalid key"):
		return "auth"
	case strings.Contains(c, "timeout") || strings.Contains(c, "deadline") || strings.Contains(c, "超时"):
		return "timeout"
	case strings.Contains(c, "500") || strings.Contains(c, "502") || strings.Contains(c, "503") ||
		strings.Contains(c, "bad gateway") || strings.Contains(c, "upstream"):
		return "upstream"
	case strings.Contains(c, "quota") || strings.Contains(c, "余额") || strings.Contains(c, "额度") ||
		strings.Contains(c, "insufficient"):
		return "quota"
	default:
		return "other"
	}
}

// GetErrorAnalysis 抓取窗口期内最近的错误日志并按类别归类
func (s *ChannelMonitorService) GetErrorAnalysis(hours, limit int) (map[string]interface{}, error) {
	if hours <= 0 || hours > 24*30 {
		hours = 24
	}
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	windowStart := time.Now().Unix() - int64(hours)*3600

	query := s.logDB.RebindQuery(`
		SELECT created_at, COALESCE(model_name, '') as model_name,
			COALESCE(channel_id, 0) as channel_id,
			COALESCE(username, '') as username,
			COALESCE(content, '') as content
		FROM logs
		WHERE type = 5 AND created_at >= ?
		ORDER BY created_at DESC
		LIMIT ?`)

	rows, err := s.logDB.Query(query, windowStart, limit)
	if err != nil {
		return nil, err
	}

	categories := map[string]int{}
	samples := make([]map[string]interface{}, 0, len(rows))
	for _, row := range rows {
		content := fmt.Sprintf("%v", row["content"])
		cat := errorCategory(content)
		categories[cat]++
		// 样本内容截断，避免超长响应
		if len(content) > 300 {
			content = content[:300] + "..."
		}
		samples = append(samples, map[string]interface{}{
			"created_at": row["created_at"],
			"model_name": row["model_name"],
			"channel_id": row["channel_id"],
			"username":   row["username"],
			"content":    content,
			"category":   cat,
		})
	}

	return map[string]interface{}{
		"categories": categories,
		"samples":    samples,
		"sampled":    len(rows),
	}, nil
}
