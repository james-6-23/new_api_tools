package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/new-api-tools/backend/internal/models"
	"github.com/new-api-tools/backend/internal/service"
)

// RegisterObservabilityV1Routes registers NewAPI v1.0+ observability & native audit endpoints.
func RegisterObservabilityV1Routes(r *gin.RouterGroup) {
	obs := r.Group("/observability")
	{
		obs.GET("/capabilities", GetSchemaCapabilitiesHandler)
		obs.GET("/instances", GetSystemInstancesHandler)
		obs.GET("/perf-metrics", GetPerfMetricsSummaryHandler)
		obs.GET("/perf-metrics/trend", GetPerfMetricsTrendHandler)
		obs.GET("/users/:user_id/sessions", GetUserSessionsHandler)
	}

	audit := r.Group("/audit-logs")
	{
		audit.GET("", ListNativeAuditLogsHandler)
	}
}

func GetSchemaCapabilitiesHandler(c *gin.Context) {
	caps := service.GetSchemaCapabilities()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    caps,
	})
}

func GetSystemInstancesHandler(c *gin.Context) {
	svc := service.NewObservabilityService()
	data, err := svc.GetSystemInstances()
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func GetPerfMetricsSummaryHandler(c *gin.Context) {
	window := c.DefaultQuery("window", "24h")
	group := c.Query("group")
	svc := service.NewObservabilityService()
	data, err := svc.GetPerfMetricsSummary(window, group)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func GetPerfMetricsTrendHandler(c *gin.Context) {
	window := c.DefaultQuery("window", "24h")
	modelName := c.Query("model")
	svc := service.NewObservabilityService()
	data, err := svc.GetPerfMetricsTrend(window, modelName)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func GetUserSessionsHandler(c *gin.Context) {
	userID, err := strconv.ParseInt(c.Param("user_id"), 10, 64)
	if err != nil || userID <= 0 {
		c.JSON(http.StatusBadRequest, models.ErrorResp("INVALID_PARAMS", "Invalid user ID", ""))
		return
	}
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	svc := service.NewObservabilityService()
	data, err := svc.GetUserSessions(userID, limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func ListNativeAuditLogsHandler(c *gin.Context) {
	page := parsePage(c)
	pageSize := parsePageSize(c, 20, 100)
	userID, _ := strconv.ParseInt(c.Query("user_id"), 10, 64)
	startTime, _ := strconv.ParseInt(c.Query("start_time"), 10, 64)
	endTime, _ := strconv.ParseInt(c.Query("end_time"), 10, 64)

	params := service.NativeAuditLogParams{
		Page:      page,
		PageSize:  pageSize,
		Search:    c.Query("search"),
		Category:  c.Query("category"),
		Result:    c.Query("result"),
		UserID:    userID,
		StartTime: startTime,
		EndTime:   endTime,
	}

	svc := service.NewObservabilityService()
	data, err := svc.ListNativeAuditLogs(params)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}
