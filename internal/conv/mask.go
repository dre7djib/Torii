package conv

import (
	"regexp"
	"strings"
)

var maskers = []*regexp.Regexp{
	regexp.MustCompile(`[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}`),
	regexp.MustCompile(`\b(?:\d{1,3}\.){3}\d{1,3}\b`),
	regexp.MustCompile(`\bsk-[A-Za-z0-9_-]{16,}`),
	regexp.MustCompile(`(?i)\bbearer\s+[A-Za-z0-9._~+/=-]{16,}`),
}

// Mask replaces e-mails, IPv4 addresses and sk-/bearer tokens with ***.
// shortcut: fixed patterns; J3-04 will drive them from the YAML config.
func Mask(s string) string {
	for _, re := range maskers {
		s = re.ReplaceAllString(s, "***")
	}
	return s
}

// maxQuestion is the length of the stored question keyword.
const maxQuestion = 256

// Question is the usage key of a user question: masked, lower-cased, cut.
func Question(s string) string {
	r := []rune(strings.ToLower(strings.TrimSpace(Mask(s))))
	if len(r) > maxQuestion {
		r = r[:maxQuestion]
	}
	return string(r)
}
