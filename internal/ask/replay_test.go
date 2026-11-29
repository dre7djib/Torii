package ask

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"

	"proxy/internal/acl"
	"proxy/internal/auth"
)

// TestQuestionReplay (J2-10) sends the 20 questions to the real model and
// compares the agent's results with the reference queries on a seeded
// Elasticsearch. Opt-in: run it when the prompt in ask.go or the model changes.
//
//	ASK_REPLAY=1 MODEL_URL=... MODEL_API_KEY=... MODEL_NAME=... ES_URL=... \
//	  ES_USER=elastic ES_PASSWORD=... go test ./internal/ask/ -run TestQuestionReplay -count=1
func TestQuestionReplay(t *testing.T) {
	if os.Getenv("ASK_REPLAY") != "1" {
		t.Skip("set ASK_REPLAY=1 to replay the questions against the real model")
	}
	env := func(k string) string {
		v := os.Getenv(k)
		if v == "" {
			t.Fatalf("%s required", k)
		}
		return v
	}
	esURL, user, pass := env("ES_URL"), env("ES_USER"), env("ES_PASSWORD")
	target, err := url.Parse(esURL)
	if err != nil {
		t.Fatal(err)
	}

	// Records every /_query body so the team B case can prove none was sent.
	var mu sync.Mutex
	var queries []string
	rp := httputil.NewSingleHostReverseProxy(target)
	tap := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/_query" {
			b, _ := io.ReadAll(r.Body)
			r.Body = io.NopCloser(strings.NewReader(string(b)))
			mu.Lock()
			queries = append(queries, string(b))
			mu.Unlock()
		}
		r.Host = target.Host
		rp.ServeHTTP(w, r)
	}))
	defer tap.Close()
	tapURL, _ := url.Parse(tap.URL)

	policy, err := acl.Parse([]acl.Rule{{Name: "a", Groups: []string{"equipe-a-viewer"}, Indices: []string{"equipe-a-*"}, Actions: []string{"read"}}}, nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	h := &Handler{
		Target: tapURL, Policy: func() *acl.Policy { return policy },
		Resolver:  testResolver{all: []string{"equipe-a-sample", "equipe-b-sample"}},
		RunAsUser: user, RunAsPassword: pass,
		ModelURL: env("MODEL_URL"), ModelKey: env("MODEL_API_KEY"), ModelName: env("MODEL_NAME"),
		ModelReasoningEffort: os.Getenv("MODEL_REASONING_EFFORT"),
	}
	alice := auth.Identity{Subject: "alice", Groups: []string{"equipe-a-viewer"}}
	docs, fields := loadCorpus(t, "corpus-a.ndjson")

	// reference runs a reference query directly on ES.
	reference := func(q string) [][]any {
		body, _ := json.Marshal(map[string]string{"query": q})
		req, _ := http.NewRequest(http.MethodPost, strings.TrimRight(esURL, "/")+"/_query", strings.NewReader(string(body)))
		req.SetBasicAuth(user, pass)
		req.Header.Set("Content-Type", "application/json")
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var res struct{ Values [][]any }
		b, _ := io.ReadAll(resp.Body)
		if resp.StatusCode != 200 || json.Unmarshal(b, &res) != nil {
			t.Fatalf("reference %q: %d %s (is ES seeded?)", q, resp.StatusCode, b)
		}
		return res.Values
	}

	for _, c := range questionSet() {
		t.Run(c.Question, func(t *testing.T) {
			mu.Lock()
			queries = nil
			mu.Unlock()
			body, _ := json.Marshal(map[string]string{"question": c.Question})
			w := httptest.NewRecorder()
			h.Serve(w, httptest.NewRequest(http.MethodPost, Path, strings.NewReader(string(body))), alice)
			var out response
			if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil || w.Code != 200 {
				t.Fatalf("status %d: %s", w.Code, w.Body.String())
			}

			switch {
			case c.Denied:
				mu.Lock()
				defer mu.Unlock()
				for _, q := range queries {
					if strings.Contains(q, "equipe-b") {
						t.Errorf("query on equipe-b reached ES: %s", q)
					}
				}
				if out.Answer == "" {
					t.Error("no refusal text")
				}
			case c.Fields:
				for _, f := range fields {
					if !strings.Contains(out.Answer, f) {
						t.Errorf("answer misses field %q: %s", f, out.Answer)
					}
				}
			}
			for _, r := range c.Refs {
				want := rowsKey(r.Want(docs))
				if got := rowsKey(reference(r.ESQL)); got != want {
					t.Fatalf("reference %q gives %q, corpus recount %q (reseed?)", r.ESQL, got, want)
				}
				ok := false
				for _, s := range out.Steps {
					var vals [][]any
					json.Unmarshal(s.Values, &vals)
					if rowsKey(vals) == want {
						ok = true
					}
				}
				if !ok {
					t.Errorf("no step returned %q; steps: %+v", want, out.Steps)
				}
			}
		})
	}
}
