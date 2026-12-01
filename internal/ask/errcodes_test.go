package ask

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"proxy/internal/auth"
)

func TestErrorCodes(t *testing.T) {
	cases := map[string]struct {
		msgs   []string
		budget *Budget
		code   string
		query  string
	}{
		"acl_denied": {msgs: []string{esqlCall("1", "FROM equipe-b-sample"), answer("sorry")}, code: CodeACLDenied},
		"esql_error": {
			msgs: []string{esqlCall("1", "FROM equipe-a-sample | bad"), answer("")},
			code: CodeESQLError, query: "FROM equipe-a-sample | bad",
		},
		"llm_unavailable": {msgs: nil, code: CodeLLMUnavailable},
		"max_turns": {
			msgs: []string{esqlCall("1", statsQ), esqlCall("2", statsQ), esqlCall("3", statsQ), esqlCall("4", statsQ), esqlCall("5", statsQ), esqlCall("6", statsQ)},
			code: CodeMaxTurns,
		},
		"budget turn tools": {
			msgs: []string{esqlCall("1", statsQ), esqlCall("2", statsQ)}, budget: &Budget{Turn: Caps{ToolCalls: 1}},
			code: "budget_tool_calls_turn",
		},
		"budget aggregate first": {
			msgs: []string{esqlCall("1", "FROM equipe-a-sample")}, budget: &Budget{}, code: "budget_aggregate_first",
		},
		"budget limit required": {
			msgs: []string{esqlCall("1", statsQ), esqlCall("2", "FROM equipe-a-sample")}, budget: &Budget{}, code: "budget_limit_required",
		},
		"budget docs turn": {
			msgs: []string{esqlCall("1", statsQ), esqlCall("2", "FROM equipe-a-sample | LIMIT 6")}, budget: &Budget{Turn: Caps{Documents: 5}},
			code: "budget_documents_turn",
		},
		"budget docs conversation": {
			msgs: []string{esqlCall("1", statsQ), esqlCall("2", "FROM equipe-a-sample | LIMIT 6")}, budget: &Budget{Conversation: Caps{Documents: 5}},
			code: "budget_documents_conversation",
		},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			f := newFakes(t, c.msgs...)
			f.h.Budget = c.budget
			_, out := f.post(`{"question":"q"}`)
			if out.Code != c.code || out.Error == "" || out.Query != c.query {
				t.Fatalf("want code %q query %q, got %+v", c.code, c.query, out)
			}
		})
	}
}

func TestBudgetConversationCode(t *testing.T) {
	f := newFakes(t, esqlCall("1", statsQ), answer("a"))
	f.h.Budget = &Budget{Conversation: Caps{ToolCalls: 1}}
	_, store := newConvFake(t)
	f.h.Store = store
	_, c := f.api("POST", ConversationsPath, `{"title":"t"}`, "alice")
	id := c["id"].(string)
	f.post(`{"question":"one","conversation_id":"` + id + `"}`)
	f2 := newFakes(t, esqlCall("2", statsQ))
	f2.h.Budget, f2.h.Store = f.h.Budget, store
	_, out := f2.post(`{"question":"two","conversation_id":"` + id + `"}`)
	if out.Code != "budget_tool_calls_conversation" {
		t.Fatalf("%+v", out)
	}
}

func TestSSEErrorEventCarriesCode(t *testing.T) {
	f := newFakes(t) // model answers 500
	w := f.postSSE(`{"question":"hi"}`)
	if body := w.Body.String(); !strings.Contains(body, "event: error") || !strings.Contains(body, `"code":"llm_unavailable"`) {
		t.Fatalf("%s", body)
	}
}

func TestExecEventsAndAggregates(t *testing.T) {
	f := newFakes(t, esqlCall("1", statsQ), esqlCall("2", "FROM equipe-a-sample | bad"), answer("ok"))
	body := f.postSSE(`{"question":"q"}`).Body.String()
	for _, want := range []string{
		`event: exec` + "\n" + `data: {"esql":"FROM equipe-a-sample | STATS c = COUNT(*)","phase":"start"}`,
		`{"ok":true,"phase":"end"}`, `{"ok":false,"phase":"end"}`, `"aggregates":true`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("missing %q in %s", want, body)
		}
	}
}

func TestTimeRangeIsAFilter(t *testing.T) {
	f := newFakes(t, esqlCall("1", statsQ), answer("ok"))
	var got string
	es := f.h.Target
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/_query" {
			b, _ := io.ReadAll(r.Body)
			got = string(b)
		}
		req, _ := http.NewRequest(r.Method, es.String()+r.URL.Path, strings.NewReader(got))
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Error(err)
			return
		}
		defer resp.Body.Close()
		io.Copy(w, resp.Body)
	}))
	defer proxy.Close()
	f.h.Target, _ = url.Parse(proxy.URL)
	_, out := f.post(`{"question":"q","from":"now-15m","to":"now"}`)
	if out.Error != "" || !strings.Contains(got, `"filter":{"range":{"@timestamp":{"gte":"now-15m","lte":"now"}}}`) {
		t.Fatalf("out %+v body %s", out, got)
	}
	if code, _ := f.post(`{"question":"q","from":"now\"; drop"}`); code != 400 {
		t.Fatalf("bad range code %d", code)
	}
}

func queryPost(f *fakes, body string) (int, response) {
	w := httptest.NewRecorder()
	f.h.ServeQuery(w, httptest.NewRequest(http.MethodPost, QueryPath, strings.NewReader(body)),
		auth.Identity{Subject: "alice", Groups: []string{"equipe-a-viewer"}})
	var out response
	json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

func TestServeQuery(t *testing.T) {
	f := newFakes(t)
	f.h.Budget = &Budget{Turn: Caps{ToolCalls: 1}} // a manual run ignores it
	if code, out := queryPost(f, `{"esql":"FROM equipe-a-sample | LIMIT 1"}`); code != 200 || len(f.queries) != 1 || out.Error != "" {
		t.Fatalf("allowed: %d %+v %v", code, out, f.queries)
	}
	if code, out := queryPost(f, `{"esql":"FROM equipe-b-sample"}`); code != 403 || out.Code != CodeACLDenied {
		t.Fatalf("denied: %d %+v", code, out)
	}
	if code, out := queryPost(f, `{"esql":"FROM equipe-a-sample | bad"}`); code != 400 || out.Code != CodeESQLError {
		t.Fatalf("esql error: %d %+v", code, out)
	}
	if len(f.queries) != 2 { // the denied query never reached Elasticsearch
		t.Fatalf("queries %v", f.queries)
	}
}
