package service

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/new-api-tools/backend/internal/database"
)

const systemInstanceStaleAfterSeconds int64 = 90

// perfMetricsBucketSeconds mirrors NewAPI's default perf_metrics bucket size
// (perf_metrics_setting.bucket_seconds, default 3600). NewAPI only flushes a
// bucket to the DB after it closes, so the newest persisted row is always the
// previous full bucket.
const perfMetricsBucketSeconds int64 = 3600

// perfWindowRange returns the [start, end] range for perf_metrics queries with
// start aligned down to a bucket boundary. Without alignment a "1h" window
// (now-3600 .. now) never contains any persisted bucket, because the latest
// flushed bucket_ts is the start of the previous hour.
func perfWindowRange(window string) (int64, int64) {
	startTs, endTs := parsePeriodToTimestamps(window)
	startTs -= startTs % perfMetricsBucketSeconds
	return startTs, endTs
}

// ObservabilityService queries NewAPI v1.0+ observability & security tables:
// perf_metrics, system_instances, audit_logs, and user_sessions.
type ObservabilityService struct {
	db    *database.Manager
	logDB *database.Manager
}

func NewObservabilityService() *ObservabilityService {
	return &ObservabilityService{
		db:    database.Get(),
		logDB: database.GetLog(),
	}
}

func (s *ObservabilityService) Capabilities() SchemaCapabilities {
	return DetectSchemaCapabilities(s.db, s.logDB)
}

// GetSystemInstances returns multi-node NewAPI instances with parsed telemetry.
func (s *ObservabilityService) GetSystemInstances() (map[string]interface{}, error) {
	caps := s.Capabilities()
	if !caps.SystemInstances {
		return map[string]interface{}{
			"supported":    false,
			"total_nodes":  0,
			"online_nodes": 0,
			"items":        []map[string]interface{}{},
		}, nil
	}

	rows, err := s.db.Query(`
		SELECT node_name, COALESCE(info, '') as info,
			COALESCE(started_at, 0) as started_at,
			COALESCE(last_seen_at, 0) as last_seen_at,
			COALESCE(created_at, 0) as created_at,
			COALESCE(updated_at, 0) as updated_at
		FROM system_instances
		ORDER BY last_seen_at DESC, node_name ASC`)
	if err != nil {
		return nil, err
	}

	now := time.Now().Unix()
	onlineCount := 0
	items := make([]map[string]interface{}, 0, len(rows))

	for _, row := range rows {
		nodeName := fmt.Sprintf("%v", row["node_name"])
		startedAt := toInt64(row["started_at"])
		lastSeenAt := toInt64(row["last_seen_at"])
		ageSec := now - lastSeenAt
		if ageSec < 0 {
			ageSec = 0
		}
		status := "online"
		if ageSec > systemInstanceStaleAfterSeconds {
			status = "stale"
		} else {
			onlineCount++
		}

		item := map[string]interface{}{
			"node_name":           nodeName,
			"status":              status,
			"started_at":          startedAt,
			"last_seen_at":        lastSeenAt,
			"heartbeat_age_sec":   ageSec,
			"stale_after_seconds": systemInstanceStaleAfterSeconds,
			"is_master":           false,
			"version":             "",
			"hostname":            "",
			"os_arch":             "",
			"cpu_percent":         nil,
			"memory_percent":      nil,
			"storage_percent":     nil,
			"storage_used_bytes":  nil,
			"storage_total_bytes": nil,
			// resources_sampled=false means NewAPI reported CPU/memory as 0, which
			// happens when its performance monitor (系统设置 → 性能设置 → 性能监控)
			// is disabled: common.StartSystemMonitor never samples, while disk usage
			// is still collected on every heartbeat.
			"resources_sampled": false,
		}

		rawInfo := strings.TrimSpace(fmt.Sprintf("%v", row["info"]))
		if rawInfo != "" && rawInfo != "<nil>" {
			var parsed map[string]interface{}
			if err := json.Unmarshal([]byte(rawInfo), &parsed); err == nil {
				item["raw_info"] = parsed
				if role, ok := parsed["role"].(map[string]interface{}); ok {
					if m, ok := role["is_master"].(bool); ok {
						item["is_master"] = m
					}
				}
				if rt, ok := parsed["runtime"].(map[string]interface{}); ok {
					item["version"] = fmt.Sprintf("%v", rt["version"])
					goos := fmt.Sprintf("%v", rt["goos"])
					goarch := fmt.Sprintf("%v", rt["goarch"])
					if goos != "" && goos != "<nil>" {
						item["os_arch"] = strings.Trim(goos+"/"+goarch, "/")
					}
				}
				if host, ok := parsed["host"].(map[string]interface{}); ok {
					if hn, ok := host["hostname"].(string); ok {
						item["hostname"] = hn
					}
				}
				if res, ok := parsed["resources"].(map[string]interface{}); ok {
					var cpuPct, memPct float64
					hasCPU, hasMem := false, false
					if cpu, ok := res["cpu"].(map[string]interface{}); ok && cpu["usage_percent"] != nil {
						cpuPct, hasCPU = toFloat64(cpu["usage_percent"]), true
					}
					if mem, ok := res["memory"].(map[string]interface{}); ok && mem["usage_percent"] != nil {
						memPct, hasMem = toFloat64(mem["usage_percent"]), true
					}
					// Used memory can never be exactly 0% on a live host; a 0 here
					// is NewAPI's zero-value SystemStatus (monitor not running).
					if hasMem && memPct > 0 {
						item["resources_sampled"] = true
						item["memory_percent"] = math.Round(memPct*10) / 10
						if hasCPU {
							item["cpu_percent"] = math.Round(cpuPct*10) / 10
						}
					}
					if st, ok := res["storage"].(map[string]interface{}); ok {
						if st["used_percent"] != nil {
							item["storage_percent"] = math.Round(toFloat64(st["used_percent"])*10) / 10
						}
						if total := toInt64(st["total_bytes"]); total > 0 {
							item["storage_total_bytes"] = total
							item["storage_used_bytes"] = toInt64(st["used_bytes"])
						}
					}
				}
			}
		}

		items = append(items, item)
	}

	return map[string]interface{}{
		"supported":    true,
		"total_nodes":  len(items),
		"online_nodes": onlineCount,
		"items":        items,
	}, nil
}

// GetPerfMetricsSummary aggregates model-level TTFT, output TPS, latency, and reliability from perf_metrics.
func (s *ObservabilityService) GetPerfMetricsSummary(window string, groupFilter string) (map[string]interface{}, error) {
	caps := s.Capabilities()
	if !caps.PerfMetrics {
		return map[string]interface{}{
			"supported": false,
			"window":    window,
			"models":    []map[string]interface{}{},
			"groups":    []string{},
		}, nil
	}

	startTs, endTs := perfWindowRange(window)
	groupCol := s.db.QuoteIdentifier("group")

	var args []interface{}
	where := "bucket_ts >= ? AND bucket_ts <= ?"
	args = append(args, startTs, endTs)
	if strings.TrimSpace(groupFilter) != "" {
		where += fmt.Sprintf(" AND %s = ?", groupCol)
		args = append(args, strings.TrimSpace(groupFilter))
	}

	query := s.db.RebindQuery(fmt.Sprintf(`
		SELECT model_name,
			COALESCE(SUM(request_count), 0) as request_count,
			COALESCE(SUM(success_count), 0) as success_count,
			COALESCE(SUM(total_latency_ms), 0) as total_latency_ms,
			COALESCE(SUM(ttft_sum_ms), 0) as ttft_sum_ms,
			COALESCE(SUM(ttft_count), 0) as ttft_count,
			COALESCE(SUM(output_tokens), 0) as output_tokens,
			COALESCE(SUM(generation_ms), 0) as generation_ms
		FROM perf_metrics
		WHERE %s
		GROUP BY model_name
		HAVING SUM(request_count) > 0
		ORDER BY SUM(request_count) DESC`, where))

	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, err
	}

	var totalReq, totalSucc, totalLatMs, totalTtftMs, totalTtftCnt, totalOutTok, totalGenMs int64
	models := make([]map[string]interface{}, 0, len(rows))

	for _, r := range rows {
		req := toInt64(r["request_count"])
		succ := toInt64(r["success_count"])
		latMs := toInt64(r["total_latency_ms"])
		ttftMs := toInt64(r["ttft_sum_ms"])
		ttftCnt := toInt64(r["ttft_count"])
		outTok := toInt64(r["output_tokens"])
		genMs := toInt64(r["generation_ms"])

		totalReq += req
		totalSucc += succ
		totalLatMs += latMs
		totalTtftMs += ttftMs
		totalTtftCnt += ttftCnt
		totalOutTok += outTok
		totalGenMs += genMs

		succRate := 0.0
		avgLat := 0.0
		if req > 0 {
			succRate = math.Round((float64(succ)/float64(req))*1000) / 10
			avgLat = math.Round(float64(latMs) / float64(req))
		}
		avgTtft := 0.0
		if ttftCnt > 0 {
			avgTtft = math.Round(float64(ttftMs) / float64(ttftCnt))
		}
		tps := 0.0
		if genMs > 0 && outTok > 0 {
			tps = math.Round((float64(outTok)*1000.0/float64(genMs))*10) / 10
		}

		models = append(models, map[string]interface{}{
			"model_name":     fmt.Sprintf("%v", r["model_name"]),
			"request_count":  req,
			"success_count":  succ,
			"success_rate":   succRate,
			"avg_latency_ms": avgLat,
			"avg_ttft_ms":    avgTtft,
			"ttft_samples":   ttftCnt,
			"output_tokens":  outTok,
			"output_tps":     tps,
		})
	}

	overallSuccRate := 0.0
	overallLat := 0.0
	if totalReq > 0 {
		overallSuccRate = math.Round((float64(totalSucc)/float64(totalReq))*1000) / 10
		overallLat = math.Round(float64(totalLatMs) / float64(totalReq))
	}
	overallTtft := 0.0
	if totalTtftCnt > 0 {
		overallTtft = math.Round(float64(totalTtftMs) / float64(totalTtftCnt))
	}
	overallTps := 0.0
	if totalGenMs > 0 && totalOutTok > 0 {
		overallTps = math.Round((float64(totalOutTok)*1000.0/float64(totalGenMs))*10) / 10
	}

	// Distinct groups available in window
	groups := make([]string, 0)
	groupRows, gErr := s.db.Query(
		s.db.RebindQuery(fmt.Sprintf(
			`SELECT DISTINCT %s as g FROM perf_metrics WHERE bucket_ts >= ? AND bucket_ts <= ? ORDER BY g ASC`,
			groupCol,
		)),
		startTs, endTs,
	)
	if gErr == nil {
		for _, gr := range groupRows {
			g := strings.TrimSpace(fmt.Sprintf("%v", gr["g"]))
			if g != "" && g != "<nil>" {
				groups = append(groups, g)
			}
		}
	}

	return map[string]interface{}{
		"supported": true,
		"window":    window,
		"overview": map[string]interface{}{
			"total_requests":       totalReq,
			"overall_success_rate": overallSuccRate,
			"overall_avg_ttft_ms":  overallTtft,
			"overall_avg_latency":  overallLat,
			"overall_output_tps":   overallTps,
			"total_output_tokens":  totalOutTok,
			"active_models":        len(models),
		},
		"models": models,
		"groups": groups,
	}, nil
}

// GetPerfMetricsTrend returns bucketed TTFT & TPS time-series for ECharts.
func (s *ObservabilityService) GetPerfMetricsTrend(window string, modelName string) (map[string]interface{}, error) {
	caps := s.Capabilities()
	if !caps.PerfMetrics {
		return map[string]interface{}{
			"supported": false,
			"points":    []map[string]interface{}{},
		}, nil
	}

	startTs, endTs := perfWindowRange(window)
	stepSec := int64(3600) // hourly
	if endTs-startTs > 3*86400 {
		stepSec = 86400 // daily for 7d/14d/30d
	}

	where := "bucket_ts >= ? AND bucket_ts <= ?"
	args := []interface{}{startTs, endTs}
	if strings.TrimSpace(modelName) != "" {
		where += " AND model_name = ?"
		args = append(args, strings.TrimSpace(modelName))
	}

	slotExpr := fmt.Sprintf("CAST((bucket_ts / %d) AS BIGINT) * %d", stepSec, stepSec)
	if !s.db.IsPG {
		slotExpr = fmt.Sprintf("FLOOR(bucket_ts / %d) * %d", stepSec, stepSec)
	}
	// SQLite compatibility when !IsPG (SQLite doesn't always have FLOOR, integer division works)
	query := s.db.RebindQuery(fmt.Sprintf(`
		SELECT %s as slot_ts,
			COALESCE(SUM(request_count), 0) as request_count,
			COALESCE(SUM(success_count), 0) as success_count,
			COALESCE(SUM(total_latency_ms), 0) as total_latency_ms,
			COALESCE(SUM(ttft_sum_ms), 0) as ttft_sum_ms,
			COALESCE(SUM(ttft_count), 0) as ttft_count,
			COALESCE(SUM(output_tokens), 0) as output_tokens,
			COALESCE(SUM(generation_ms), 0) as generation_ms
		FROM perf_metrics
		WHERE %s
		GROUP BY slot_ts
		ORDER BY slot_ts ASC`, slotExpr, where))

	rows, err := s.db.Query(query, args...)
	if err != nil {
		// SQLite fallback (without FLOOR)
		sqliteSlot := fmt.Sprintf("(bucket_ts / %d) * %d", stepSec, stepSec)
		fallbackQuery := s.db.RebindQuery(fmt.Sprintf(`
			SELECT %s as slot_ts,
				COALESCE(SUM(request_count), 0) as request_count,
				COALESCE(SUM(success_count), 0) as success_count,
				COALESCE(SUM(total_latency_ms), 0) as total_latency_ms,
				COALESCE(SUM(ttft_sum_ms), 0) as ttft_sum_ms,
				COALESCE(SUM(ttft_count), 0) as ttft_count,
				COALESCE(SUM(output_tokens), 0) as output_tokens,
				COALESCE(SUM(generation_ms), 0) as generation_ms
			FROM perf_metrics
			WHERE %s
			GROUP BY slot_ts
			ORDER BY slot_ts ASC`, sqliteSlot, where))
		rows, err = s.db.Query(fallbackQuery, args...)
		if err != nil {
			return nil, err
		}
	}

	points := make([]map[string]interface{}, 0, len(rows))
	for _, r := range rows {
		ts := toInt64(r["slot_ts"])
		req := toInt64(r["request_count"])
		succ := toInt64(r["success_count"])
		latMs := toInt64(r["total_latency_ms"])
		ttftMs := toInt64(r["ttft_sum_ms"])
		ttftCnt := toInt64(r["ttft_count"])
		outTok := toInt64(r["output_tokens"])
		genMs := toInt64(r["generation_ms"])

		avgTtft := 0.0
		if ttftCnt > 0 {
			avgTtft = math.Round(float64(ttftMs) / float64(ttftCnt))
		}
		avgLat := 0.0
		succRate := 0.0
		if req > 0 {
			avgLat = math.Round(float64(latMs) / float64(req))
			succRate = math.Round((float64(succ)/float64(req))*1000) / 10
		}
		tps := 0.0
		if genMs > 0 && outTok > 0 {
			tps = math.Round((float64(outTok)*1000.0/float64(genMs))*10) / 10
		}

		points = append(points, map[string]interface{}{
			"timestamp":      ts,
			"request_count":  req,
			"success_rate":   succRate,
			"avg_ttft_ms":    avgTtft,
			"avg_latency_ms": avgLat,
			"output_tps":     tps,
		})
	}

	return map[string]interface{}{
		"supported": true,
		"step_sec":  stepSec,
		"points":    points,
	}, nil
}

// NativeAuditLogParams defines filters for NewAPI's native audit_logs table.
type NativeAuditLogParams struct {
	Page      int
	PageSize  int
	Search    string
	Category  string
	Result    string // "success", "failed", ""
	UserID    int64
	StartTime int64
	EndTime   int64
}

// ListNativeAuditLogs queries NewAPI v1.0's native audit_logs table.
func (s *ObservabilityService) ListNativeAuditLogs(params NativeAuditLogParams) (map[string]interface{}, error) {
	caps := s.Capabilities()
	if !caps.AuditLogs {
		return map[string]interface{}{
			"supported":   false,
			"items":       []map[string]interface{}{},
			"categories":  []string{},
			"total":       0,
			"page":        1,
			"page_size":   params.PageSize,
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

	if params.UserID > 0 {
		conditions = append(conditions, "user_id = ?")
		args = append(args, params.UserID)
	}
	if strings.TrimSpace(params.Category) != "" {
		conditions = append(conditions, "category = ?")
		args = append(args, strings.TrimSpace(params.Category))
	}
	if params.Result == "success" {
		conditions = append(conditions, "success = ?")
		args = append(args, true)
	} else if params.Result == "failed" {
		conditions = append(conditions, "success = ?")
		args = append(args, false)
	}
	if params.StartTime > 0 {
		conditions = append(conditions, "created_at >= ?")
		args = append(args, params.StartTime)
	}
	if params.EndTime > 0 {
		conditions = append(conditions, "created_at <= ?")
		args = append(args, params.EndTime)
	}
	if q := strings.TrimSpace(params.Search); q != "" {
		like := "%" + q + "%"
		conditions = append(conditions, "(COALESCE(username,'') LIKE ? OR COALESCE(action,'') LIKE ? OR COALESCE(ip,'') LIKE ? OR COALESCE(route,'') LIKE ? OR COALESCE(content,'') LIKE ?)")
		args = append(args, like, like, like, like, like)
	}

	where := "1=1"
	if len(conditions) > 0 {
		where = strings.Join(conditions, " AND ")
	}

	countRow, err := s.db.QueryOne(
		s.db.RebindQuery(fmt.Sprintf("SELECT COUNT(*) as cnt FROM audit_logs WHERE %s", where)),
		args...,
	)
	if err != nil {
		return nil, err
	}
	total := int64(0)
	if countRow != nil {
		total = toInt64(countRow["cnt"])
	}
	totalPages := (total + int64(params.PageSize) - 1) / int64(params.PageSize)
	if totalPages < 1 {
		totalPages = 1
	}

	offset := (params.Page - 1) * params.PageSize
	queryArgs := append(append([]interface{}{}, args...), params.PageSize, offset)

	rows, err := s.db.Query(
		s.db.RebindQuery(fmt.Sprintf(`
			SELECT id,
				COALESCE(event_id, '') as event_id,
				COALESCE(user_id, 0) as user_id,
				COALESCE(username, '') as username,
				COALESCE(actor_role, 0) as actor_role,
				COALESCE(created_at, 0) as created_at,
				COALESCE(category, '') as category,
				COALESCE(action, '') as action,
				COALESCE(token_ref, '') as token_ref,
				COALESCE(auth_method, '') as auth_method,
				COALESCE(ip, '') as ip,
				COALESCE(user_agent, '') as user_agent,
				COALESCE(method, '') as method,
				COALESCE(route, '') as route,
				COALESCE(status, 0) as status,
				COALESCE(success, true) as success,
				COALESCE(request_id, '') as request_id,
				COALESCE(content, '') as content
			FROM audit_logs
			WHERE %s
			ORDER BY created_at DESC, id DESC
			LIMIT ? OFFSET ?`, where)),
		queryArgs...,
	)
	if err != nil {
		return nil, err
	}
	if rows == nil {
		rows = []map[string]interface{}{}
	}

	catRows, _ := s.db.Query(`SELECT DISTINCT COALESCE(category, '') as category FROM audit_logs ORDER BY category ASC`)
	categories := make([]string, 0, len(catRows))
	for _, cr := range catRows {
		c := strings.TrimSpace(fmt.Sprintf("%v", cr["category"]))
		if c != "" && c != "<nil>" {
			categories = append(categories, c)
		}
	}

	return map[string]interface{}{
		"supported":   true,
		"items":       rows,
		"categories":  categories,
		"total":       total,
		"page":        params.Page,
		"page_size":   params.PageSize,
		"total_pages": totalPages,
	}, nil
}

// GetUserSessions returns login sessions / devices from NewAPI's user_sessions table.
func (s *ObservabilityService) GetUserSessions(userID int64, limit int) (map[string]interface{}, error) {
	caps := s.Capabilities()
	if !caps.UserSessions {
		return map[string]interface{}{
			"supported":    false,
			"active_count": 0,
			"unique_ips":   0,
			"items":        []map[string]interface{}{},
		}, nil
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}

	rows, err := s.db.Query(
		s.db.RebindQuery(`
			SELECT sid,
				user_id,
				COALESCE(status, '') as status,
				COALESCE(login_method, '') as login_method,
				COALESCE(ip, '') as ip,
				COALESCE(user_agent, '') as user_agent,
				COALESCE(created_at, 0) as created_at,
				COALESCE(last_active_at, 0) as last_active_at,
				COALESCE(expires_at, 0) as expires_at,
				COALESCE(revoked_at, 0) as revoked_at,
				COALESCE(revoked_reason, '') as revoked_reason
			FROM user_sessions
			WHERE user_id = ?
			ORDER BY last_active_at DESC, created_at DESC
			LIMIT ?`),
		userID, limit,
	)
	if err != nil {
		return nil, err
	}

	now := time.Now().Unix()
	activeCount := 0
	ipSet := make(map[string]struct{})
	ipsToLookup := make([]string, 0)

	for _, r := range rows {
		ip := strings.TrimSpace(fmt.Sprintf("%v", r["ip"]))
		if ip != "" && ip != "<nil>" {
			if _, seen := ipSet[ip]; !seen {
				ipSet[ip] = struct{}{}
				ipsToLookup = append(ipsToLookup, ip)
			}
		}
	}

	geoMap := map[string]IPGeoInfo{}
	if IsIPGeoAvailable() && len(ipsToLookup) > 0 {
		geoMap = LookupIPGeoBatch(ipsToLookup)
	}

	items := make([]map[string]interface{}, 0, len(rows))
	for _, r := range rows {
		sid := fmt.Sprintf("%v", r["sid"])
		maskedSID := sid
		if len(sid) > 8 {
			maskedSID = sid[:8]
		}
		rawStatus := strings.TrimSpace(fmt.Sprintf("%v", r["status"]))
		expiresAt := toInt64(r["expires_at"])
		effectiveStatus := rawStatus
		if effectiveStatus == "active" && expiresAt > 0 && expiresAt <= now {
			effectiveStatus = "expired"
		}
		if effectiveStatus == "active" {
			activeCount++
		}

		ip := strings.TrimSpace(fmt.Sprintf("%v", r["ip"]))
		geoLabel := ""
		if info, ok := geoMap[ip]; ok {
			geoLabel = geoDisplayLabel(info)
		}
		ua := fmt.Sprintf("%v", r["user_agent"])

		items = append(items, map[string]interface{}{
			"sid_short":      maskedSID,
			"status":         effectiveStatus,
			"login_method":   fmt.Sprintf("%v", r["login_method"]),
			"ip":             ip,
			"geo_label":      geoLabel,
			"user_agent":     ua,
			"device_summary": summarizeUserAgent(ua),
			"created_at":     toInt64(r["created_at"]),
			"last_active_at": toInt64(r["last_active_at"]),
			"expires_at":     expiresAt,
			"revoked_at":     toInt64(r["revoked_at"]),
			"revoked_reason": fmt.Sprintf("%v", r["revoked_reason"]),
		})
	}

	return map[string]interface{}{
		"supported":    true,
		"active_count": activeCount,
		"unique_ips":   len(ipSet),
		"items":        items,
	}, nil
}

func summarizeUserAgent(ua string) string {
	u := strings.ToLower(ua)
	if strings.TrimSpace(u) == "" {
		return "未知设备"
	}

	osName := "Other OS"
	switch {
	case strings.Contains(u, "iphone") || strings.Contains(u, "ipad"):
		osName = "iOS"
	case strings.Contains(u, "android"):
		osName = "Android"
	case strings.Contains(u, "mac os x") || strings.Contains(u, "macintosh"):
		osName = "macOS"
	case strings.Contains(u, "windows"):
		osName = "Windows"
	case strings.Contains(u, "linux"):
		osName = "Linux"
	}

	browser := "Browser"
	switch {
	case strings.Contains(u, "edg/"):
		browser = "Edge"
	case strings.Contains(u, "chrome/") && !strings.Contains(u, "edg/"):
		browser = "Chrome"
	case strings.Contains(u, "firefox/"):
		browser = "Firefox"
	case strings.Contains(u, "safari/") && !strings.Contains(u, "chrome/"):
		browser = "Safari"
	case strings.Contains(u, "curl/") || strings.Contains(u, "python") || strings.Contains(u, "go-http-client"):
		browser = "CLI/SDK"
	}

	return osName + " · " + browser
}
