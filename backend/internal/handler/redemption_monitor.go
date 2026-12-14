package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/new-api-tools/backend/internal/models"
	"github.com/new-api-tools/backend/internal/service"
)

// RegisterRedemptionMonitorRoutes registers /api/redemption-monitor endpoints
func RegisterRedemptionMonitorRoutes(r *gin.RouterGroup) {
	g := r.Group("/redemption-monitor")
	{
		g.GET("/config", GetRedemptionMonitorConfig)
		g.POST("/config", SaveRedemptionMonitorConfig)
		g.GET("/overview", GetRedemptionMonitorOverview)
		g.GET("/alerts", ListRedemptionMonitorAlerts)
		g.DELETE("/alerts", ClearRedemptionMonitorAlerts)
		g.POST("/scan", RunRedemptionMonitorScan)
		g.POST("/webhook/test", TestRedemptionMonitorWebhook)
	}
}

// GET /api/redemption-monitor/config
func GetRedemptionMonitorConfig(c *gin.Context) {
	svc := service.NewRedemptionMonitorService()
	c.JSON(http.StatusOK, gin.H{"success": true, "data": svc.PublicConfig()})
}

// POST /api/redemption-monitor/config
func SaveRedemptionMonitorConfig(c *gin.Context) {
	var req service.RedemptionMonitorConfigUpdate
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResp("INVALID_PARAMS", "Invalid request body", err.Error()))
		return
	}
	svc := service.NewRedemptionMonitorService()
	if _, err := svc.SaveConfig(req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResp("SAVE_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "配置已保存", "data": svc.PublicConfig()})
}

// GET /api/redemption-monitor/overview?minutes=60
func GetRedemptionMonitorOverview(c *gin.Context) {
	minutes, _ := strconv.Atoi(c.DefaultQuery("minutes", "60"))
	svc := service.NewRedemptionMonitorService()
	data, err := svc.GetOverview(minutes)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

// GET /api/redemption-monitor/alerts
func ListRedemptionMonitorAlerts(c *gin.Context) {
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "20"))
	offset, _ := strconv.Atoi(c.DefaultQuery("offset", "0"))
	svc := service.NewRedemptionMonitorService()
	c.JSON(http.StatusOK, gin.H{
		"success": true,
		"data":    svc.ListAlerts(limit, offset, c.Query("rule"), c.Query("level")),
	})
}

// DELETE /api/redemption-monitor/alerts
func ClearRedemptionMonitorAlerts(c *gin.Context) {
	service.NewRedemptionMonitorService().ClearAlerts()
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "告警记录已清空"})
}

// POST /api/redemption-monitor/scan
func RunRedemptionMonitorScan(c *gin.Context) {
	svc := service.NewRedemptionMonitorService()
	res, err := svc.RunScan(true)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("SCAN_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": res})
}

// POST /api/redemption-monitor/webhook/test
func TestRedemptionMonitorWebhook(c *gin.Context) {
	var req struct {
		Type   string  `json:"type"`
		URL    string  `json:"url"`
		Secret *string `json:"secret"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, models.ErrorResp("INVALID_PARAMS", "Invalid request body", err.Error()))
		return
	}
	err := service.TestRedemptionWebhook(service.RedemptionWebhookConfig{Type: req.Type, URL: req.URL}, req.Secret)
	if err != nil {
		c.JSON(http.StatusOK, gin.H{"success": false, "message": "推送失败: " + err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "message": "测试消息已发送"})
}
