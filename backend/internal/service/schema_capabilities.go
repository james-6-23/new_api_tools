package service

import (
	"database/sql"
	"fmt"
	"sync"

	"github.com/new-api-tools/backend/internal/database"
)

// SchemaCapabilities describes which NewAPI v1.0+ tables and columns are present
// in the connected database(s). All flags degrade gracefully to false on older
// NewAPI deployments so SQL queries never reference missing relations/columns.
type SchemaCapabilities struct {
	PerfMetrics          bool `json:"perf_metrics"`
	SystemInstances      bool `json:"system_instances"`
	AuditLogs            bool `json:"audit_logs"`
	UserSessions         bool `json:"user_sessions"`
	Subscriptions        bool `json:"subscriptions"`
	QuotaCacheTokens     bool `json:"quota_cache_tokens"`
	LogsUpstreamReqID    bool `json:"logs_upstream_request_id"`
	TokensAutoGroups     bool `json:"tokens_auto_groups"`
	TokensAllowQuotaRead bool `json:"tokens_allow_user_quota_query"`
}

type capCacheKey struct {
	mainDB *sql.DB
	logDB  *sql.DB
}

var (
	capCacheMu sync.RWMutex
	capCache   = make(map[capCacheKey]SchemaCapabilities)
)

// ResetSchemaCapabilitiesCache clears cached schema detection (used in tests).
func ResetSchemaCapabilitiesCache() {
	capCacheMu.Lock()
	defer capCacheMu.Unlock()
	capCache = make(map[capCacheKey]SchemaCapabilities)
}

// GetSchemaCapabilities detects and caches NewAPI v1.0+ tables/columns for the
// active main DB and log DB connections.
func GetSchemaCapabilities() SchemaCapabilities {
	db := database.Get()
	logDB := database.GetLog()
	return DetectSchemaCapabilities(db, logDB)
}

// DetectSchemaCapabilities inspects the given managers and caches per *sql.DB pair.
func DetectSchemaCapabilities(db, logDB *database.Manager) SchemaCapabilities {
	if db == nil || db.DB == nil {
		return SchemaCapabilities{}
	}
	if logDB == nil || logDB.DB == nil {
		logDB = db
	}

	key := capCacheKey{mainDB: db.DB.DB, logDB: logDB.DB.DB}
	capCacheMu.RLock()
	if cached, ok := capCache[key]; ok {
		capCacheMu.RUnlock()
		return cached
	}
	capCacheMu.RUnlock()

	caps := SchemaCapabilities{
		PerfMetrics:      safeTableExists(db, "perf_metrics"),
		SystemInstances:  safeTableExists(db, "system_instances"),
		AuditLogs:        safeTableExists(db, "audit_logs"),
		UserSessions:     safeTableExists(db, "user_sessions"),
		Subscriptions:    safeTableExists(db, "subscription_plans") && safeTableExists(db, "subscription_orders") && safeTableExists(db, "user_subscriptions"),
		QuotaCacheTokens: safeTableExists(db, "quota_data") && safeColumnExists(db, "quota_data", "cache_read_tokens") && safeColumnExists(db, "quota_data", "cache_creation_tokens"),
		LogsUpstreamReqID: safeColumnExists(logDB, "logs", "upstream_request_id"),
		TokensAutoGroups:  safeColumnExists(db, "tokens", "auto_groups"),
		TokensAllowQuotaRead: safeColumnExists(db, "tokens", "allow_user_quota_query"),
	}

	capCacheMu.Lock()
	capCache[key] = caps
	capCacheMu.Unlock()

	return caps
}

// safeTableExists works across PostgreSQL, MySQL, ClickHouse, and SQLite (tests).
func safeTableExists(m *database.Manager, tableName string) bool {
	if m == nil || m.DB == nil {
		return false
	}
	if m.IsPG {
		row, err := m.QueryOne(
			`SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1 LIMIT 1`,
			tableName,
		)
		return err == nil && row != nil
	}
	if m.IsCH {
		row, err := m.QueryOne(
			`SELECT 1 FROM system.tables WHERE database = currentDatabase() AND name = ? LIMIT 1`,
			tableName,
		)
		return err == nil && row != nil
	}
	// Try MySQL information_schema first
	row, err := m.QueryOne(
		`SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1`,
		tableName,
	)
	if err == nil {
		return row != nil
	}
	// Fallback for SQLite in unit tests
	sqliteRow, sErr := m.QueryOne(
		`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1`,
		tableName,
	)
	return sErr == nil && sqliteRow != nil
}

// safeColumnExists works across PostgreSQL, MySQL, ClickHouse, and SQLite (tests).
func safeColumnExists(m *database.Manager, tableName, columnName string) bool {
	if m == nil || m.DB == nil {
		return false
	}
	if m.IsPG {
		row, err := m.QueryOne(
			`SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2 LIMIT 1`,
			tableName, columnName,
		)
		return err == nil && row != nil
	}
	if m.IsCH {
		row, err := m.QueryOne(
			`SELECT 1 FROM system.columns WHERE database = currentDatabase() AND table = ? AND name = ? LIMIT 1`,
			tableName, columnName,
		)
		return err == nil && row != nil
	}
	// Try MySQL information_schema first
	row, err := m.QueryOne(
		`SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1`,
		tableName, columnName,
	)
	if err == nil {
		return row != nil
	}
	// Fallback for SQLite in unit tests
	rows, sErr := m.Query(fmt.Sprintf("PRAGMA table_info(%s)", m.QuoteIdentifier(tableName)))
	if sErr != nil {
		return false
	}
	for _, r := range rows {
		if fmt.Sprintf("%v", r["name"]) == columnName {
			return true
		}
	}
	return false
}
