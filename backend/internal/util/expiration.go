package util

import (
	"errors"
	"fmt"
	"strings"
	"time"
)

const (
	SecondsPerDay = 86400
	MinValidYear  = 1970
	MaxValidYear  = 9999
)

// ErrInvalidDateFilter indicates an invalid date format, out-of-bounds year,
// or inverted start/end date range in query filters.
var ErrInvalidDateFilter = errors.New("invalid date filter")

// CalculateExpiration calculates expiration timestamp based on mode
// mode: "never" (returns 0), "days" (now + days*86400), "date" (parse date string)
func CalculateExpiration(mode string, days int, expireDate string) (int64, error) {
	switch mode {
	case "never", "":
		return 0, nil
	case "days":
		if days < 0 {
			return 0, fmt.Errorf("days must be non-negative")
		}
		return time.Now().Unix() + int64(days)*SecondsPerDay, nil
	case "date":
		if strings.TrimSpace(expireDate) == "" {
			return 0, fmt.Errorf("expire_date is required for date mode")
		}
		return parseDateToTimestamp(expireDate, false)
	default:
		return 0, fmt.Errorf("unknown expire mode: %s", mode)
	}
}

// parseDateToTimestamp parses a date string to Unix timestamp.
// Supports ISO 8601 / RFC3339, datetime-local (with or without seconds), and YYYY-MM-DD.
// Strictly enforces 4-digit years within [1970, 9999].
func parseDateToTimestamp(dateStr string, endOfDay bool) (int64, error) {
	trimmed := strings.TrimSpace(dateStr)
	if trimmed == "" {
		return 0, fmt.Errorf("%w: 日期不能为空", ErrInvalidDateFilter)
	}

	layouts := []string{
		time.RFC3339,
		"2006-01-02T15:04:05",
		"2006-01-02T15:04",
		"2006-01-02",
	}

	for _, layout := range layouts {
		var (
			t   time.Time
			err error
		)
		if layout == time.RFC3339 {
			t, err = time.Parse(layout, trimmed)
		} else {
			t, err = time.ParseInLocation(layout, trimmed, time.Local)
		}
		if err == nil {
			if y := t.Year(); y < MinValidYear || y > MaxValidYear {
				return 0, fmt.Errorf("%w: 年份超出有效范围 (%d)，仅支持 %d-%d", ErrInvalidDateFilter, y, MinValidYear, MaxValidYear)
			}
			if endOfDay && layout == "2006-01-02" {
				t = t.Add(23*time.Hour + 59*time.Minute + 59*time.Second)
			}
			return t.Unix(), nil
		}
	}

	return 0, fmt.Errorf("%w: 日期格式无效 (%s)，请使用 YYYY-MM-DD 且年份为 4 位数字", ErrInvalidDateFilter, trimmed)
}

// ParseDateToTimestampPublic is the exported version for use outside util
func ParseDateToTimestampPublic(dateStr string, endOfDay bool) (int64, error) {
	return parseDateToTimestamp(dateStr, endOfDay)
}

// ParseDateRange validates optional startDate and endDate strings, returning their
// Unix timestamps (nil when empty) or an ErrInvalidDateFilter error if either date
// is malformed / out-of-range or startDate is later than endDate.
func ParseDateRange(startDate, endDate string) (*int64, *int64, error) {
	var startTs, endTs *int64

	if s := strings.TrimSpace(startDate); s != "" {
		ts, err := parseDateToTimestamp(s, false)
		if err != nil {
			return nil, nil, err
		}
		startTs = &ts
	}

	if e := strings.TrimSpace(endDate); e != "" {
		ts, err := parseDateToTimestamp(e, true)
		if err != nil {
			return nil, nil, err
		}
		endTs = &ts
	}

	if startTs != nil && endTs != nil && *startTs > *endTs {
		return nil, nil, fmt.Errorf("%w: 开始日期 (%s) 不能晚于结束日期 (%s)", ErrInvalidDateFilter, strings.TrimSpace(startDate), strings.TrimSpace(endDate))
	}

	return startTs, endTs, nil
}
