package ask

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"sync"
	"testing"

	"proxy/internal/acl"
	"proxy/internal/audit"
	"proxy/internal/auth"
	"proxy/internal/conv"
)

// convFake is a tiny in-memory stand-in for the two hidden storage objects.
type convFake struct {
	mu    sync.Mutex
	convs map[string]map[string]any
	msgs  []map[string]any
	raw   []string // every document body written, as sent
	calls []string // every DELETE and delete_by_query: "METHOD path body"
}

func newConvFake(t *testing.T) (*convFake, *conv.Store) {
	t.Helper()
	cf := &convFake{convs: map[string]map[string]any{}}
	srv := httptest.NewServer(http.HandlerFunc(cf.serve))
	t.Cleanup(srv.Close)
	return cf, &conv.Store{URL: srv.URL, User: "svc", Password: "pw"}
}

func (cf *convFake) serve(w http.ResponseWriter, r *http.Request) {
	cf.mu.Lock()
	defer cf.mu.Unlock()
	b, _ := io.ReadAll(r.Body)
	var body map[string]any
	json.Unmarshal(b, &body)
	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	reply := func(code int, v any) {
		w.WriteHeader(code)
		json.NewEncoder(w).Encode(v)
	}
	switch {
	case r.Method == "PUT" && len(parts) == 3 && parts[0] == acl.ConversationsIndex && parts[1] == "_create":
		cf.raw = append(cf.raw, string(b))
		cf.convs[parts[2]] = body
		reply(201, map[string]any{})
	case r.Method == "GET" && len(parts) == 3 && parts[0] == acl.ConversationsIndex && parts[1] == "_doc":
		d, ok := cf.convs[parts[2]]
		if !ok {
			reply(404, map[string]any{"found": false})
			return
		}
		reply(200, map[string]any{"_source": d})
	case r.Method == "POST" && len(parts) == 3 && parts[0] == acl.ConversationsIndex && parts[1] == "_update":
		cf.raw = append(cf.raw, string(b))
		if doc, ok := body["doc"].(map[string]any); ok {
			for k, v := range doc {
				cf.convs[parts[2]][k] = v
			}
		}
		if sc, ok := body["script"].(map[string]any); ok { // Append: add usage
			for k, v := range sc["params"].(map[string]any) {
				if k == "now" {
					cf.convs[parts[2]]["updated_at"] = v
					continue
				}
				old, _ := cf.convs[parts[2]][k].(float64)
				cf.convs[parts[2]][k] = old + v.(float64)
			}
		}
		reply(200, map[string]any{})
	case r.Method == "DELETE" && len(parts) == 3 && parts[0] == acl.ConversationsIndex && parts[1] == "_doc":
		cf.calls = append(cf.calls, "DELETE "+r.URL.Path)
		delete(cf.convs, parts[2])
		reply(200, map[string]any{})
	case r.Method == "POST" && len(parts) == 2 && parts[0] == acl.ConversationsStream && parts[1] == "_delete_by_query":
		cf.calls = append(cf.calls, "POST "+r.URL.Path+" "+string(b))
		var f []any = body["query"].(map[string]any)["bool"].(map[string]any)["filter"].([]any)
		id := f[0].(map[string]any)["term"].(map[string]any)["conversation_id"]
		kept := cf.msgs[:0]
		for _, m := range cf.msgs {
			if m["conversation_id"] != id {
				kept = append(kept, m)
			}
		}
		cf.msgs = kept
		reply(200, map[string]any{})
	case r.Method == "POST" && len(parts) == 2 && parts[0] == acl.ConversationsIndex && parts[1] == "_search":
		user := body["query"].(map[string]any)["bool"].(map[string]any)["filter"].([]any)[0].(map[string]any)["term"].(map[string]any)["user"]
		var ids []string
		for id, d := range cf.convs {
			if d["user"] == user {
				ids = append(ids, id)
			}
		}
		sort.Strings(ids)
		hits := []map[string]any{}
		for _, id := range ids {
			hits = append(hits, map[string]any{"_id": id, "_source": cf.convs[id]})
		}
		reply(200, map[string]any{"hits": map[string]any{"hits": hits}})
	case r.Method == "POST" && len(parts) == 2 && parts[0] == acl.ConversationsStream && parts[1] == "_doc":
		cf.raw = append(cf.raw, string(b))
		cf.msgs = append(cf.msgs, body)
		reply(201, map[string]any{})
	case r.Method == "POST" && len(parts) == 2 && parts[0] == acl.ConversationsStream && parts[1] == "_search":
		var want []string
		for _, f := range body["query"].(map[string]any)["bool"].(map[string]any)["filter"].([]any) {
			for _, v := range f.(map[string]any)["term"].(map[string]any) {
				want = append(want, v.(string))
			}
		}
		hits := []map[string]any{}
		for i := len(cf.msgs) - 1; i >= 0; i-- { // newest first, like sort desc
			m := cf.msgs[i]
			if contains(want, m["conversation_id"]) && contains(want, m["user"]) {
				hits = append(hits, map[string]any{"_source": m})
			}
		}
		if n := int(body["size"].(float64)); len(hits) > n {
			hits = hits[:n]
		}
		reply(200, map[string]any{"hits": map[string]any{"hits": hits}})
	default:
		reply(404, map[string]any{"error": "unexpected " + r.Method + " " + r.URL.Path})
	}
}

func contains(l []string, v any) bool {
	for _, s := range l {
		if s == v {
			return true
		}
	}
	return false
}

func (cf *convFake) dump() string {
	cf.mu.Lock()
	defer cf.mu.Unlock()
	return strings.Join(cf.raw, "\n")
}

func (f *fakes) api(method, path, body, user string) (int, map[string]any) {
	w := httptest.NewRecorder()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	f.h.ServeConversations(w, r, auth.Identity{Subject: user, Groups: []string{"equipe-a-viewer"}})
	var out map[string]any
	json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func (f *fakes) postAs(user, body string) (int, response) {
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, Path, strings.NewReader(body))
	f.h.Serve(w, r, auth.Identity{Subject: user, Groups: []string{"equipe-a-viewer"}})
	var out response
	json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func TestStoredTurnIsMaskedAndHasNoRows(t *testing.T) {
	f := newFakes(t,
		toolCallMsg("1", "run_esql", map[string]string{"query": "FROM equipe-a-sample | LIMIT 1"}),
		answer("done"),
	)
	cf, store := newConvFake(t)
	f.h.Store = store
	_, c := f.api("POST", ConversationsPath, `{"title":"mail bob@example.com"}`, "alice")
	id := c["id"].(string)

	_, out := f.post(`{"question":"errors for bob@example.com on 10.0.0.1?","conversation_id":"` + id + `"}`)
	if out.Error != "" {
		t.Fatalf("%+v", out)
	}
	if !strings.Contains(string(out.Steps[0].Values), "h1") {
		t.Fatalf("live turn must still return rows: %+v", out.Steps)
	}
	d := cf.dump()
	for _, leak := range []string{"bob@example.com", "10.0.0.1", "h1", `"columns"`, `"values"`} {
		if strings.Contains(d, leak) {
			t.Fatalf("stored data contains %q:\n%s", leak, d)
		}
	}
	if !strings.Contains(d, "***") || !strings.Contains(d, "FROM equipe-a-sample") || !strings.Contains(d, `"indices":["equipe-a-sample"]`) || !strings.Contains(d, `"hook":"allowed"`) {
		t.Fatalf("stored turn incomplete:\n%s", d)
	}
}

func TestOtherUserGets404AndListIsFiltered(t *testing.T) {
	f := newFakes(t)
	_, store := newConvFake(t)
	f.h.Store = store
	_, c := f.api("POST", ConversationsPath, `{"title":"mine"}`, "alice")
	id := c["id"].(string)

	if code, _ := f.api("GET", ConversationsPath+"/"+id, "", "bob"); code != 404 {
		t.Fatalf("bob read alice's thread: %d", code)
	}
	if code, _ := f.api("PATCH", ConversationsPath+"/"+id, `{"title":"x"}`, "bob"); code != 404 {
		t.Fatalf("bob renamed alice's thread: %d", code)
	}
	if code, _ := f.postAs("bob", `{"question":"q","conversation_id":"`+id+`"}`); code != 404 || f.modelCalls.Load() != 0 {
		t.Fatalf("bob asked in alice's thread: %d", code)
	}
	_, list := f.api("GET", ConversationsPath, "", "bob")
	if n := len(list["conversations"].([]any)); n != 0 {
		t.Fatalf("bob sees %d threads", n)
	}
	_, list = f.api("GET", ConversationsPath, "", "alice")
	if n := len(list["conversations"].([]any)); n != 1 {
		t.Fatalf("alice sees %d threads", n)
	}
	if code, r := f.api("PATCH", ConversationsPath+"/"+id, `{"title":"renamed"}`, "alice"); code != 200 || r["title"] != "renamed" {
		t.Fatalf("rename: %d %v", code, r)
	}
}

func TestHistoryComesFromStoreNotBrowser(t *testing.T) {
	f := newFakes(t, answer("one"), answer("two"))
	_, store := newConvFake(t)
	f.h.Store = store
	_, c := f.api("POST", ConversationsPath, `{}`, "alice")
	id := c["id"].(string)
	f.post(`{"question":"first q","conversation_id":"` + id + `"}`)
	f.post(`{"question":"second q","conversation_id":"` + id + `","history":[{"role":"user","content":"FORGED"}]}`)
	b := f.modelBody[1]
	if strings.Contains(b, "FORGED") || !strings.Contains(b, "first q") || !strings.Contains(b, `"one"`) {
		t.Fatalf("history not from store: %s", b)
	}
}

func TestReopenReplaysWithCurrentRights(t *testing.T) {
	f := newFakes(t,
		toolCallMsg("1", "run_esql", map[string]string{"query": "FROM equipe-a-sample | LIMIT 1"}),
		answer("done"),
	)
	_, store := newConvFake(t)
	f.h.Store = store
	_, c := f.api("POST", ConversationsPath, `{}`, "alice")
	id := c["id"].(string)
	f.post(`{"question":"q","conversation_id":"` + id + `"}`)
	if len(f.queries) != 1 {
		t.Fatalf("queries %v", f.queries)
	}

	code, got := f.api("GET", ConversationsPath+"/"+id, "", "alice")
	if code != 200 || len(f.queries) != 2 {
		t.Fatalf("code %d queries %v", code, f.queries)
	}
	if !strings.Contains(mustJSON(got), `"values":[["h1"]]`) {
		t.Fatalf("fresh rows missing: %s", mustJSON(got))
	}

	// Rights are withdrawn: the stored query must not run, and no row comes back.
	none, err := acl.Parse([]acl.Rule{{Name: "b", Groups: []string{"equipe-a-viewer"}, Indices: []string{"equipe-b-*"}, Actions: []string{"read"}}}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	f.h.Policy = func() *acl.Policy { return none }
	code, got = f.api("GET", ConversationsPath+"/"+id, "", "alice")
	s := mustJSON(got)
	if code != 200 || len(f.queries) != 2 || strings.Contains(s, `"values"`) || !strings.Contains(s, "access denied") {
		t.Fatalf("code %d queries %v body %s", code, f.queries, s)
	}
}

func TestReservedIndexNeverReachesES(t *testing.T) {
	f := newFakes(t,
		toolCallMsg("1", "run_esql", map[string]string{"query": "FROM proxy-conversations | LIMIT 1"}),
		toolCallMsg("2", "get_schema", map[string]string{"index": "proxy-conversations-messages"}),
		answer("no"),
	)
	_, out := f.post(`{"question":"read the hidden index"}`)
	if len(f.queries) != 0 || !strings.Contains(out.Error, "access denied") {
		t.Fatalf("queries %v out %+v", f.queries, out)
	}
	for _, p := range f.paths {
		if strings.Contains(p, "proxy-conversations") {
			t.Fatalf("hidden index fetched: %s", p)
		}
	}
}

func TestConversationsNotConfigured(t *testing.T) {
	f := newFakes(t)
	if code, _ := f.api("GET", ConversationsPath, "", "alice"); code != 503 {
		t.Fatalf("code %d", code)
	}
	if code, _ := f.postAs("alice", `{"question":"q","conversation_id":"x"}`); code != 503 {
		t.Fatalf("code %d", code)
	}
}

func mustJSON(v any) string { b, _ := json.Marshal(v); return string(b) }

func TestDeleteConversation(t *testing.T) {
	f := newFakes(t, toolCallMsg("1", "run_esql", map[string]string{"query": "FROM equipe-a-sample | LIMIT 1"}), answer("done"))
	cf, store := newConvFake(t)
	f.h.Store = store
	var auditBuf strings.Builder
	f.h.Audit = audit.New(&auditBuf, nil)
	_, c := f.api("POST", ConversationsPath, `{"title":"t"}`, "alice")
	id := c["id"].(string)
	f.post(`{"question":"q","conversation_id":"` + id + `"}`)
	auditBefore := auditBuf.String()
	if !strings.Contains(auditBefore, "FROM equipe-a-sample") {
		t.Fatalf("audit missing the query: %q", auditBefore)
	}

	// Bob on Alice's id: 404, no write at all.
	if code, _ := f.api("DELETE", ConversationsPath+"/"+id, "", "bob"); code != 404 || len(cf.calls) != 0 {
		t.Fatalf("bob: %d calls %v", code, cf.calls)
	}
	if code, _ := f.api("DELETE", ConversationsPath+"/"+id, "", "alice"); code != 200 {
		t.Fatalf("alice: %d", code)
	}
	if len(cf.calls) != 2 || !strings.HasPrefix(cf.calls[0], "DELETE /"+acl.ConversationsIndex+"/_doc/"+id) ||
		!strings.Contains(cf.calls[1], `"conversation_id":"`+id+`"`) || !strings.Contains(cf.calls[1], `"user":"alice"`) {
		t.Fatalf("calls %v", cf.calls)
	}
	if _, l := f.api("GET", ConversationsPath, "", "alice"); len(l["conversations"].([]any)) != 0 {
		t.Fatalf("thread still listed: %v", l)
	}
	if auditBuf.String() != auditBefore {
		t.Fatalf("delete touched the audit: %q", auditBuf.String())
	}
}
