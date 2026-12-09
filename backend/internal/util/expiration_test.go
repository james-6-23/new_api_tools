package util

import (
	"errors"
	"testing"
)

func TestParseDateRange_RejectsSixDigitYearsAndInvertedRange(t *testing.T) {
	invalidCases := []struct {
		name      string
		startDate string
		endDate   string
	}{
		{name: "six_digit_start_year", startDate: "202611-11-20", endDate: "2026-11-20"},
		{name: "six_digit_end_year", startDate: "2026-11-01", endDate: "202611-11-20"},
		{name: "extended_iso_six_digit_year", startDate: "+202611-11-20T00:00:00Z", endDate: ""},
		{name: "pre_epoch_incomplete_year", startDate: "0026-11-20", endDate: "2026-11-20"},
		{name: "start_after_end", startDate: "2026-11-25", endDate: "2026-11-20"},
		{name: "garbage_date", startDate: "not-a-date", endDate: ""},
	}

	for _, tc := range invalidCases {
		t.Run(tc.name, func(t *testing.T) {
			_, _, err := ParseDateRange(tc.startDate, tc.endDate)
			if err == nil {
				t.Fatalf("expected error for start=%q end=%q, got nil", tc.startDate, tc.endDate)
			}
			if !errors.Is(err, ErrInvalidDateFilter) {
				t.Fatalf("expected ErrInvalidDateFilter, got %v", err)
			}
		})
	}
}

func TestParseDateRange_ValidRangesAndDatetimeLocal(t *testing.T) {
	s, e, err := ParseDateRange("2026-11-20", "2026-11-20")
	if err != nil {
		t.Fatalf("same-day range should be valid: %v", err)
	}
	if s == nil || e == nil || *e-*s != SecondsPerDay-1 {
		t.Fatalf("expected full single-day span (86399s), got start=%v end=%v", s, e)
	}

	// datetime-local without seconds (YYYY-MM-DDTHH:mm) used by redemption expiration
	ts, err := CalculateExpiration("date", 0, "2027-06-15T18:30")
	if err != nil || ts <= 0 {
		t.Fatalf("datetime-local without seconds should parse: ts=%d err=%v", ts, err)
	}
}
