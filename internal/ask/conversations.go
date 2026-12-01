package ask

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"slices"
	"strings"
	"time"

	"proxy/internal/acl"
	"proxy/internal/auth"
	"proxy/internal/conv"
	"proxy/internal/esql"
	"proxy/internal/teams"
)

// ConversationsPath is the prefix of the conversation API.
const ConversationsPath = "/_proxy/conversations"

// maxReplay caps the stored queries re-run by one GET.
// shortcut: first 20 queries only, page the replay if threads grow.
const maxReplay = 20

// storedHistory loads question/answer pairs of one thread of this caller.
//
// With edit set, only messages before that user question are returned, and
// cutTS says where to cut once the new answer is ready.
func (h *Handler) storedHistory(ctx context.Context, id auth.Identity, convID string, edit *int) (storedHist, conv.Usage, int, string) {
	if h.Store == nil {
		return storedHist{}, conv.Usage{}, http.StatusServiceUnavailable, "conversations not configured"
	}
	c, err := h.Store.Get(ctx, id.Subject, convID)
	if err != nil {
		if errors.Is(err, conv.ErrNotFound) {
			return storedHist{}, conv.Usage{}, http.StatusNotFound, "conversation not found"
		}
		return storedHist{}, conv.Usage{}, http.StatusBadGateway, "conversation lookup failed"
	}
	limit := maxHistory
	if edit != nil {
		limit = maxEditScan
	}
	msgs, err := h.Store.Messages(ctx, id.Subject, convID, limit)
	if err != nil {
		return storedHist{}, conv.Usage{}, http.StatusBadGateway, "conversation lookup failed"
	}
	var out storedHist
	if edit != nil {
		at, n := -1, 0
		for i, m := range msgs {
			if m.Role != "user" {
				continue
			}
			if n == *edit {
				at = i
				break
			}
			n++
		}
		if *edit < 0 || at < 0 {
			return storedHist{}, conv.Usage{}, http.StatusBadRequest, "edit_from out of range"
		}
		out.cutTS = msgs[at].Timestamp
		msgs = msgs[:at]
		if len(msgs) > maxHistory {
			msgs = msgs[len(msgs)-maxHistory:]
		}
	}
	hist := make([]historyMsg, 0, len(msgs))
	for _, m := range msgs {
		if (m.Role == "user" || m.Role == "assistant") && m.Content != "" {
			hist = append(hist, historyMsg{Role: m.Role, Content: clip(m.Content, maxHistoryBytes)})
		}
	}
	out.msgs = hist
	return out, c.Usage, 0, ""
}

// maxEditScan bounds how many stored messages are scanned for the edited question.
const maxEditScan = 1000

type storedHist struct {
	msgs  []historyMsg
	cutTS string
}

// persist appends the finished turn. It runs after the answer is sent, on its
// own deadline (the client may already be gone), and only logs on failure
// without the content. Result rows are never stored.
func (h *Handler) persist(id auth.Identity, req request, resp response, lastDenial string, t tally) {
	if h.Store == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	// An edit replaces the old tail only once a real answer exists; a failed
	// turn leaves the stored thread as it was.
	if req.cutTS != "" {
		if resp.Error != "" {
			return
		}
		if err := h.Store.TruncateFrom(ctx, id.Subject, req.ConversationID, req.cutTS); err != nil {
			log.Printf("conversations: edit truncate failed: %v", err)
			return
		}
	}

	var queries, indices []string
	for _, st := range resp.Steps {
		queries = append(queries, conv.Mask(st.ESQL))
		indices = append(indices, esql.Parse(st.ESQL).Indices...)
	}
	hook := "allowed"
	if lastDenial != "" {
		hook = conv.Mask(lastDenial)
	}
	answer := resp.Answer
	if answer == "" {
		answer = resp.Error
	}
	err := h.Store.Append(ctx, id.Subject, req.ConversationID,
		conv.Usage{Tools: t.tools, Docs: t.docs, Tokens: t.tokens},
		conv.Message{Role: "user", Content: conv.Mask(req.Question), Question: conv.Question(req.Question)},
		conv.Message{Role: "assistant", Content: conv.Mask(answer), Esql: queries, Indices: indices,
			Hook: hook, Model: h.ModelName, Tokens: t.tokens, Tools: t.tools, Docs: t.docs,
			Ran: t.ran, Failed: t.failed, Teams: h.teamNames(id)},
	)
	if err != nil {
		log.Printf("conversations: store turn failed: %v", err)
	}
}

// teamNames lists the caller's teams, or ["none"].
func (h *Handler) teamNames(id auth.Identity) []string {
	var out []string
	for _, m := range h.memberships(id) {
		if !slices.Contains(out, m.Team) {
			out = append(out, m.Team)
		}
	}
	if len(out) == 0 {
		return []string{"none"}
	}
	return out
}

func (h *Handler) memberships(id auth.Identity) []teams.Membership {
	if h.Teams == nil {
		return nil
	}
	return h.Teams.Memberships(id.Groups)
}

// MePath is the caller's own scope: teams and index patterns.
const MePath = "/_proxy/me"

// ServeMe answers GET /_proxy/me, the same teams/indices as /auth/me for
// callers that arrive through Kibana's per-user relay.
func (h *Handler) ServeMe(w http.ResponseWriter, r *http.Request, id auth.Identity) {
	w.Header().Set("X-elastic-product", "Elasticsearch")
	if r.Method != http.MethodGet {
		writeAny(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var tc *teams.Config
	if h != nil {
		tc = h.Teams
	}
	names, indices := tc.Scope(id.Groups)
	writeAny(w, http.StatusOK, map[string]any{"subject": id.Subject, "teams": names, "indices": indices})
}

// UsagePath is the admin usage report (J2-17).
const UsagePath = "/_proxy/usage"

// ServeUsage answers GET /_proxy/usage. Anyone without the admin level of at
// least one team gets a 403 with no figure in the body.
func (h *Handler) ServeUsage(w http.ResponseWriter, r *http.Request, id auth.Identity) {
	w.Header().Set("X-elastic-product", "Elasticsearch")
	if r.Method != http.MethodGet {
		writeAny(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	if h == nil || !slices.ContainsFunc(h.memberships(id), func(m teams.Membership) bool { return m.Level == teams.Admin }) {
		writeAny(w, http.StatusForbidden, map[string]string{"error": "admin only"})
		return
	}
	if h.Store == nil {
		writeAny(w, http.StatusServiceUnavailable, map[string]string{"error": "conversations not configured"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), loopTimeout)
	defer cancel()
	rep, err := h.Store.Usage(ctx)
	if err != nil {
		log.Printf("usage: aggregation failed: %v", err)
		writeAny(w, http.StatusBadGateway, map[string]string{"error": "usage unavailable"})
		return
	}
	writeAny(w, http.StatusOK, rep)
}

type convMessage struct {
	Role    string      `json:"role"`
	Content string      `json:"content"`
	Hook    string      `json:"hook,omitempty"`
	Steps   []replayRow `json:"steps,omitempty"`
}

// replayRow is a stored query run again now: fresh rows, or the refusal.
type replayRow struct {
	ESQL    string          `json:"esql"`
	Columns json.RawMessage `json:"columns,omitempty"`
	Values  json.RawMessage `json:"values,omitempty"`
	Error   string          `json:"error,omitempty"`
}

// ServeConversations answers /_proxy/conversations[/{id}] for an authenticated
// caller. Every read and write is filtered on the caller's subject; another
// user's thread is a 404.
func (h *Handler) ServeConversations(w http.ResponseWriter, r *http.Request, id auth.Identity) {
	w.Header().Set("X-elastic-product", "Elasticsearch")
	if h == nil || h.Store == nil {
		writeJSON(w, http.StatusServiceUnavailable, response{Error: "conversations not configured"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), loopTimeout)
	defer cancel()

	rest := strings.Trim(strings.TrimPrefix(r.URL.Path, ConversationsPath), "/")
	switch {
	case rest == "" && r.Method == http.MethodPost:
		var body struct {
			Title string `json:"title"`
		}
		if !readBody(w, r, &body) {
			return
		}
		title := strings.TrimSpace(body.Title)
		if title == "" {
			title = "New chat"
		}
		c, err := h.Store.Create(ctx, id.Subject, clip(title, 200))
		if err != nil {
			log.Printf("conversations: create failed: %v", err)
			writeAny(w, http.StatusBadGateway, map[string]string{"error": "conversation store failed"})
			return
		}
		writeAny(w, http.StatusOK, c)
	case rest == "" && r.Method == http.MethodGet:
		list, err := h.Store.List(ctx, id.Subject)
		if err != nil {
			log.Printf("conversations: list failed: %v", err)
			writeAny(w, http.StatusBadGateway, map[string]string{"error": "conversation store failed"})
			return
		}
		writeAny(w, http.StatusOK, map[string]any{"conversations": list})
	case rest != "" && !strings.Contains(rest, "/") && r.Method == http.MethodGet:
		h.getConversation(ctx, w, id, rest, acl.DecideContext{RemoteAddr: r.RemoteAddr, Method: r.Method, Time: time.Now()})
	case rest != "" && !strings.Contains(rest, "/") && r.Method == http.MethodDelete:
		if err := h.Store.Delete(ctx, id.Subject, rest); err != nil {
			storeError(w, err)
			return
		}
		writeAny(w, http.StatusOK, map[string]string{"id": rest})
	case rest != "" && !strings.Contains(rest, "/") && r.Method == http.MethodPatch:
		var body struct {
			Title string `json:"title"`
		}
		if !readBody(w, r, &body) {
			return
		}
		title := strings.TrimSpace(body.Title)
		if title == "" {
			writeAny(w, http.StatusBadRequest, map[string]string{"error": "title required"})
			return
		}
		if err := h.Store.Rename(ctx, id.Subject, rest, clip(title, 200)); err != nil {
			storeError(w, err)
			return
		}
		writeAny(w, http.StatusOK, map[string]string{"id": rest, "title": conv.Mask(clip(title, 200))})
	default:
		writeAny(w, http.StatusNotFound, map[string]string{"error": "not found"})
	}
}

// getConversation returns the thread with its stored text and every stored
// ES|QL re-run now with the caller's current rights. Fresh rows are not written back.
func (h *Handler) getConversation(ctx context.Context, w http.ResponseWriter, id auth.Identity, convID string, dc acl.DecideContext) {
	c, err := h.Store.Get(ctx, id.Subject, convID)
	if err != nil {
		storeError(w, err)
		return
	}
	stored, err := h.Store.Messages(ctx, id.Subject, convID, 200)
	if err != nil {
		log.Printf("conversations: read failed: %v", err)
		writeAny(w, http.StatusBadGateway, map[string]string{"error": "conversation store failed"})
		return
	}
	replayed := 0
	msgs := make([]convMessage, 0, len(stored))
	for _, m := range stored {
		cm := convMessage{Role: m.Role, Content: m.Content, Hook: m.Hook}
		for _, q := range m.Esql {
			row := replayRow{ESQL: q}
			if replayed >= maxReplay {
				row.Error = "not re-run (too many queries in this thread)"
			} else {
				replayed++
				if err := h.beforeRun(ctx, id, dc, q); err != nil {
					h.writeAudit(id, q, 0, err)
					row.Error = err.Error()
				} else if cols, vals, err := h.run(ctx, id, q, nil); err != nil {
					h.writeAudit(id, q, 0, nil)
					row.Error = clip(err.Error(), 500)
				} else {
					h.writeAudit(id, q, rowCount(vals), nil)
					row.Columns, row.Values = afterRun(cols, vals)
				}
			}
			cm.Steps = append(cm.Steps, row)
		}
		msgs = append(msgs, cm)
	}
	writeAny(w, http.StatusOK, map[string]any{"id": c.ID, "title": c.Title, "updated_at": c.UpdatedAt, "messages": msgs})
}

func storeError(w http.ResponseWriter, err error) {
	if errors.Is(err, conv.ErrNotFound) {
		writeAny(w, http.StatusNotFound, map[string]string{"error": "conversation not found"})
		return
	}
	log.Printf("conversations: store failed: %v", err)
	writeAny(w, http.StatusBadGateway, map[string]string{"error": "conversation store failed"})
}

func readBody(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(v); err != nil && !errors.Is(err, io.EOF) {
		writeAny(w, http.StatusBadRequest, map[string]string{"error": "invalid body"})
		return false
	}
	return true
}

func writeAny(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}
