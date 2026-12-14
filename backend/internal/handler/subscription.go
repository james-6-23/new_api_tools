package handler

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/new-api-tools/backend/internal/models"
	"github.com/new-api-tools/backend/internal/service"
)

// RegisterSubscriptionRoutes registers NewAPI subscription analytics & audit endpoints.
func RegisterSubscriptionRoutes(r *gin.RouterGroup) {
	g := r.Group("/subscriptions")
	{
		g.GET("/overview", GetSubscriptionOverviewHandler)
		g.GET("/plans", ListSubscriptionPlansHandler)
		g.GET("/orders", ListSubscriptionOrdersHandler)
		g.GET("/payment-methods", ListSubscriptionPaymentMethodsHandler)
		g.GET("/active", ListUserSubscriptionsHandler)
		g.GET("/trends", GetSubscriptionTrendsHandler)
	}
}

func GetSubscriptionOverviewHandler(c *gin.Context) {
	days, _ := strconv.Atoi(c.DefaultQuery("days", "30"))
	svc := service.NewSubscriptionService()
	data, err := svc.GetOverview(days)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func ListSubscriptionPlansHandler(c *gin.Context) {
	svc := service.NewSubscriptionService()
	data, err := svc.ListPlans()
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func ListSubscriptionOrdersHandler(c *gin.Context) {
	page := parsePage(c)
	pageSize := parsePageSize(c, 20, 100)
	planID, _ := strconv.ParseInt(c.Query("plan_id"), 10, 64)

	params := service.SubscriptionOrderParams{
		Page:          page,
		PageSize:      pageSize,
		Status:        c.Query("status"),
		PlanID:        planID,
		PaymentMethod: c.Query("payment_method"),
		Search:        c.Query("search"),
	}

	svc := service.NewSubscriptionService()
	data, err := svc.ListOrders(params)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func ListSubscriptionPaymentMethodsHandler(c *gin.Context) {
	svc := service.NewSubscriptionService()
	data, err := svc.ListOrderPaymentMethods()
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func ListUserSubscriptionsHandler(c *gin.Context) {
	page := parsePage(c)
	pageSize := parsePageSize(c, 20, 100)
	planID, _ := strconv.ParseInt(c.Query("plan_id"), 10, 64)

	params := service.UserSubscriptionParams{
		Page:     page,
		PageSize: pageSize,
		Status:   c.Query("status"),
		PlanID:   planID,
		Search:   c.Query("search"),
	}

	svc := service.NewSubscriptionService()
	data, err := svc.ListUserSubscriptions(params)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}

func GetSubscriptionTrendsHandler(c *gin.Context) {
	days, _ := strconv.Atoi(c.DefaultQuery("days", "30"))
	svc := service.NewSubscriptionService()
	data, err := svc.GetOrderTrends(days)
	if err != nil {
		c.JSON(http.StatusInternalServerError, models.ErrorResp("QUERY_ERROR", err.Error(), ""))
		return
	}
	c.JSON(http.StatusOK, gin.H{"success": true, "data": data})
}
