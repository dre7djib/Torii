package ask

import (
	"context"
	"net/http"
	"time"

	"proxy/internal/acl"
	"proxy/internal/auth"
	"proxy/internal/esql"
)

// QueryPath runs one ES|QL query the user wrote or edited, without the model.
const QueryPath = "/_proxy/query"

// manualMaxRows caps a hand-run query (ES|QL's own default LIMIT is 1000).
const manualMaxRows = 1000

// ServeQuery answers POST /_proxy/query {esql, from?, to?}. It goes through
// the same ACL (beforeRun) and audit as run_esql. It does not touch the
// budget: the user typed it, the ACL still bounds it, and rows are capped.
// Decision: a manual run spends no document budget (J2-14 replay does not either).
func (h *Handler) ServeQuery(w http.ResponseWriter, r *http.Request, id auth.Identity) {
	w.Header().Set("X-elastic-product", "Elasticsearch")
	fail := func(status int, code, msg string) {
		writeAny(w, status, response{Error: msg, Code: code})
	}
	if r.Method != http.MethodPost {
		fail(http.StatusMethodNotAllowed, "", "method not allowed")
		return
	}
	if h == nil || h.Policy == nil {
		fail(http.StatusServiceUnavailable, "", "assistant not configured")
		return
	}
	var req struct {
		ESQL string `json:"esql"`
		From string `json:"from"`
		To   string `json:"to"`
	}
	if !readBody(w, r, &req) {
		return
	}
	if req.ESQL == "" || len(req.ESQL) > 8<<10 {
		fail(http.StatusBadRequest, "", "query required")
		return
	}
	rng, err := parseRange(req.From, req.To)
	if err != nil {
		fail(http.StatusBadRequest, "", err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), loopTimeout)
	defer cancel()
	dc := acl.DecideContext{RemoteAddr: r.RemoteAddr, Method: r.Method, Time: time.Now()}
	if err := h.beforeRun(ctx, id, dc, req.ESQL); err != nil {
		h.writeAudit(id, req.ESQL, 0, err)
		fail(http.StatusForbidden, CodeACLDenied, err.Error())
		return
	}
	cols, vals, err := h.run(ctx, id, req.ESQL, rng)
	if err != nil {
		h.writeAudit(id, req.ESQL, 0, nil)
		if ctx.Err() != nil {
			fail(http.StatusGatewayTimeout, CodeTimeout, "timed out")
			return
		}
		fail(http.StatusBadRequest, CodeESQLError, clip(err.Error(), 4096))
		return
	}
	h.writeAudit(id, req.ESQL, rowCount(vals), nil)
	writeAny(w, http.StatusOK, step{
		ESQL: req.ESQL, Columns: cols, Values: truncateRows(vals, manualMaxRows),
		Aggregates: esql.Parse(req.ESQL).Aggregates,
	})
}
