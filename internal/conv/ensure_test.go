package conv

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

func TestEnsureRetention(t *testing.T) {
	var mu sync.Mutex
	got := map[string]string{}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		got[r.Method+" "+r.URL.Path] = string(b)
		mu.Unlock()
		w.Write([]byte("{}"))
	}))
	defer srv.Close()
	s := &Store{URL: srv.URL, RetentionDays: 7}
	if err := s.Ensure(context.Background()); err != nil {
		t.Fatal(err)
	}
	if p := got["PUT /_ilm/policy/proxy-conversations"]; !strings.Contains(p, `"min_age":"7d"`) || !strings.Contains(p, `"max_age":"1d"`) {
		t.Fatalf("policy: %s", p)
	}
	if tpl := got["PUT /_index_template/proxy-conversations-messages"]; !strings.Contains(tpl, `"index.lifecycle.name":"proxy-conversations"`) {
		t.Fatalf("template: %s", tpl)
	}
	if got["PUT /proxy-conversations-messages/_settings"] == "" {
		t.Fatal("existing data stream not covered")
	}
	if m := got["PUT /proxy-conversations-messages/_mapping"]; !strings.Contains(m, `"question"`) || !strings.Contains(m, `"teams"`) {
		t.Fatalf("mapping: %s", m)
	}
	if sweep := got["POST /proxy-conversations/_delete_by_query"]; !strings.Contains(sweep, "now-7d") {
		t.Fatalf("sweep: %s", sweep)
	}
}
