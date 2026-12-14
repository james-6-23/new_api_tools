package service

import (
	"reflect"
	"testing"
)

func TestBuildSinglePointModelsDedupesGroups(t *testing.T) {
	rows := []map[string]interface{}{
		{"ability_group": "default", "model": "claude-opus-4-5", "channel_id": int64(3), "enabled": true, "channel_name": "Anthropic"},
		{"ability_group": "vip", "model": "claude-opus-4-5", "channel_id": int64(3), "enabled": true, "channel_name": "Anthropic"},
		{"ability_group": "svip", "model": "claude-opus-4-5", "channel_id": int64(3), "enabled": true, "channel_name": "Anthropic"},
		// 被禁用的 ability 不计入分组
		{"ability_group": "old", "model": "claude-opus-4-5", "channel_id": int64(3), "enabled": false, "channel_name": "Anthropic"},
		// 多渠道支撑的模型不是单点
		{"ability_group": "default", "model": "gpt-4o", "channel_id": int64(1), "enabled": true, "channel_name": "OpenAI"},
		{"ability_group": "default", "model": "gpt-4o", "channel_id": int64(2), "enabled": true, "channel_name": "Azure"},
		{"ability_group": "default", "model": "deepseek-r1", "channel_id": int64(5), "enabled": "1", "channel_name": "DeepSeek"},
	}
	channelsByModel := map[string]map[int64]bool{
		"claude-opus-4-5": {3: true},
		"gpt-4o":          {1: true, 2: true},
		"deepseek-r1":     {5: true},
	}

	got := buildSinglePointModels(rows, channelsByModel)
	if len(got) != 2 {
		t.Fatalf("expected 2 single-point models, got %d: %#v", len(got), got)
	}
	if got[0]["model"] != "claude-opus-4-5" || got[1]["model"] != "deepseek-r1" {
		t.Fatalf("unexpected order: %#v", got)
	}
	if !reflect.DeepEqual(got[0]["groups"], []string{"default", "svip", "vip"}) {
		t.Fatalf("unexpected groups: %#v", got[0]["groups"])
	}
	if got[0]["channel_id"] != int64(3) || got[0]["channel_name"] != "Anthropic" {
		t.Fatalf("unexpected channel: %#v", got[0])
	}
}
