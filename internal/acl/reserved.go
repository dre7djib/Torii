package acl

import "strings"

// Names of the hidden conversation storage (J2-14). Only the proxy's service
// account may touch them; no rule can grant them to anyone else.
const (
	ConversationsIndex  = "proxy-conversations"
	ConversationsStream = "proxy-conversations-messages"
	backingPrefix       = ".ds-" + ConversationsStream
)

// IsReserved reports whether name is the conversation index, its message data
// stream, or one of that stream's backing indices.
func IsReserved(name string) bool {
	n := strings.ToLower(strings.TrimSpace(name))
	return n == ConversationsIndex || n == ConversationsStream || strings.HasPrefix(n, backingPrefix)
}

// MentionsReserved is a cheap textual check for paths and request bodies.
func MentionsReserved(s string) bool {
	s = strings.ToLower(s)
	return strings.Contains(s, ConversationsIndex)
}
