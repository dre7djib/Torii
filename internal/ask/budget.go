package ask

import (
	"proxy/internal/conv"
	"proxy/internal/esql"
)

// Caps are one budget layer; zero means "not capped".
type Caps struct{ ToolCalls, Documents, Tokens int }

// Budget caps a turn and a whole conversation (J2-13).
type Budget struct{ Turn, Conversation Caps }

// Budget stops: the message the user reads and the stable code behind it.
const (
	stopToolsTurn  = "stopped: turn tool-call budget exceeded"
	stopToolsConv  = "stopped: conversation tool-call budget exceeded"
	stopTokensTurn = "stopped: turn token budget exceeded"
	stopTokensConv = "stopped: conversation token budget exceeded"
	stopAggregate  = "stopped: aggregate with STATS before reading rows"
	stopNeedsLimit = "stopped: raw query needs a LIMIT"
	stopDocsTurn   = "stopped: document budget exceeded"
	stopDocsConv   = "stopped: conversation document budget exceeded"
)

var stopCodes = map[string]string{
	stopToolsTurn:  "budget_tool_calls_turn",
	stopToolsConv:  "budget_tool_calls_conversation",
	stopTokensTurn: "budget_tokens_turn",
	stopTokensConv: "budget_tokens_conversation",
	stopAggregate:  "budget_aggregate_first",
	stopNeedsLimit: "budget_limit_required",
	stopDocsTurn:   "budget_documents_turn",
	stopDocsConv:   "budget_documents_conversation",
}

// tally is what this request has spent, on top of what the conversation
// had spent before it (prev).
type tally struct {
	tools, docs, tokens int
	stats               bool // a STATS query already ran this turn
	ran, failed         int  // run_esql executed / refused or errored (J2-17)
	prev                conv.Usage
}

// record books a query that ran: raw rows count as documents, STATS unlocks raw reads.
func (t *tally) record(st *step) {
	if p := esql.Parse(st.ESQL); p.Aggregates {
		t.stats = true
	} else {
		t.docs += rowCount(st.Values)
	}
}

// over reports whether spent has reached a non-zero cap.
func over(spent, cap int) bool { return cap > 0 && spent >= cap }

// room is how many more units fit under both non-zero caps (-1: unlimited).
func room(spentTurn, capTurn, spentConv, capConv int) int {
	r := -1
	for _, l := range [][2]int{{spentTurn, capTurn}, {spentConv, capConv}} {
		if l[1] > 0 && (r < 0 || l[1]-l[0] < r) {
			r = max(l[1]-l[0], 0)
		}
	}
	return r
}

// checkBudget runs before the tool and before the ACL. A non-empty result
// ends the loop; the tool is not executed. Otherwise the call is counted.
// It is not part of beforeRun: J2-14 replay must not pay the budget.
func (h *Handler) checkBudget(t *tally, tc toolCall) string {
	b := h.Budget
	if b == nil || (tc.Function.Name != "run_esql" && tc.Function.Name != "get_schema") {
		return ""
	}
	switch {
	case over(t.tools, b.Turn.ToolCalls):
		return stopToolsTurn
	case over(t.prev.Tools+t.tools, b.Conversation.ToolCalls):
		return stopToolsConv
	case over(t.tokens, b.Turn.Tokens):
		return stopTokensTurn
	case over(t.prev.Tokens+t.tokens, b.Conversation.Tokens):
		return stopTokensConv
	}
	if tc.Function.Name == "run_esql" {
		if msg := h.checkRows(t, tc.Function.Arguments); msg != "" {
			return msg
		}
	}
	t.tools++
	return ""
}

func (h *Handler) checkRows(t *tally, args string) string {
	query, err := stringArg(args, "query")
	if err != nil {
		return ""
	}
	p := esql.Parse(query)
	if p.Uncertain || p.Aggregates {
		return "" // uncertain: the ACL denies it; STATS reads no documents
	}
	if !t.stats {
		return stopAggregate
	}
	if p.Limit < 0 {
		return stopNeedsLimit
	}
	b := h.Budget
	if r := room(t.docs, b.Turn.Documents, t.prev.Docs+t.docs, b.Conversation.Documents); r >= 0 && p.Limit > r {
		if c := b.Conversation.Documents; c > 0 && p.Limit > c-(t.prev.Docs+t.docs) {
			return stopDocsConv
		}
		return stopDocsTurn
	}
	return ""
}
