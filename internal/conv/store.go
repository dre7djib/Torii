// Package conv stores Ask conversations in hidden Elasticsearch indices,
// written with the proxy's own service account (no run_as). A conversation
// is one document in an index; its messages are append-only documents in a
// data stream. Result rows (columns, values) are never stored.
package conv

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"proxy/internal/acl"
)

// ErrNotFound covers a missing conversation and one owned by someone else.
var ErrNotFound = errors.New("conversation not found")

// Store talks to Elasticsearch as the service account.
type Store struct {
	URL      string
	User     string
	Password string
	Client   *http.Client
}

// Usage is what a conversation has spent so far (J2-13 budget).
type Usage struct {
	Tools  int `json:"tools"`
	Docs   int `json:"docs"`
	Tokens int `json:"tokens"`
}

// Conversation is one thread; UpdatedAt is RFC 3339. Usage is filled by Get only.
type Conversation struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	UpdatedAt string `json:"updated_at"`
	Usage     Usage  `json:"-"`
}

// Message is one stored turn half. Esql lists the queries a turn ran.
type Message struct {
	Timestamp      string   `json:"@timestamp"`
	ConversationID string   `json:"conversation_id,omitempty"`
	User           string   `json:"user,omitempty"`
	Role           string   `json:"role"`
	Content        string   `json:"content"`
	Esql           []string `json:"esql,omitempty"`
	Indices        []string `json:"indices,omitempty"`
	Hook           string   `json:"hook,omitempty"`
	Model          string   `json:"model,omitempty"`
	Tokens         int      `json:"tokens,omitempty"`
	Tools          int      `json:"tools,omitempty"`
	Docs           int      `json:"docs,omitempty"`
}

func (s *Store) client() *http.Client {
	if s.Client != nil {
		return s.Client
	}
	return &http.Client{Timeout: 15 * time.Second}
}

// do returns the status and body. 4xx/5xx are not errors here.
func (s *Store) do(ctx context.Context, method, path string, body any) (int, []byte, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return 0, nil, err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(s.URL, "/")+path, rd)
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Basic "+base64.StdEncoding.EncodeToString([]byte(s.User+":"+s.Password)))
	resp, err := s.client().Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	return resp.StatusCode, b, err
}

func (s *Store) must(ctx context.Context, method, path string, body any, okStatus ...int) error {
	code, b, err := s.do(ctx, method, path, body)
	if err != nil {
		return err
	}
	if code >= 200 && code < 300 {
		return nil
	}
	for _, ok := range okStatus {
		if code == ok {
			return nil
		}
	}
	return fmt.Errorf("%s %s: status %d: %s", method, path, code, clip(string(b), 200))
}

func clip(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}

// Ensure creates the template, the hidden index and the data stream.
// It is idempotent; the proxy must not listen if it fails.
func (s *Store) Ensure(ctx context.Context) error {
	msgMappings := map[string]any{"dynamic": false, "properties": map[string]any{
		"@timestamp":      map[string]string{"type": "date"},
		"conversation_id": map[string]string{"type": "keyword"},
		"user":            map[string]string{"type": "keyword"},
		"role":            map[string]string{"type": "keyword"},
		"content":         map[string]string{"type": "text"},
		"esql":            map[string]string{"type": "text"},
		"indices":         map[string]string{"type": "keyword"},
		"hook":            map[string]string{"type": "text"},
		"model":           map[string]string{"type": "keyword"},
		"tokens":          map[string]string{"type": "integer"},
		"tools":           map[string]string{"type": "integer"},
		"docs":            map[string]string{"type": "integer"},
	}}
	if err := s.must(ctx, http.MethodPut, "/_index_template/"+acl.ConversationsStream, map[string]any{
		"index_patterns": []string{acl.ConversationsStream},
		"data_stream":    map[string]any{"hidden": true},
		"priority":       500,
		"template":       map[string]any{"mappings": msgMappings},
	}); err != nil {
		return err
	}
	if err := s.must(ctx, http.MethodPut, "/_data_stream/"+acl.ConversationsStream, nil, http.StatusBadRequest); err != nil {
		return err
	}
	return s.must(ctx, http.MethodPut, "/"+acl.ConversationsIndex, map[string]any{
		"settings": map[string]any{"index.hidden": true, "number_of_replicas": 0},
		"mappings": map[string]any{"dynamic": false, "properties": map[string]any{
			"user":       map[string]string{"type": "keyword"},
			"title":      map[string]string{"type": "text"},
			"updated_at": map[string]string{"type": "date"},
		}},
	}, http.StatusBadRequest) // 400: resource_already_exists_exception
}

func newID() string {
	b := make([]byte, 16)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func now() string { return time.Now().UTC().Format(time.RFC3339Nano) }

// Create starts an empty conversation owned by user.
func (s *Store) Create(ctx context.Context, user, title string) (Conversation, error) {
	c := Conversation{ID: newID(), Title: Mask(title), UpdatedAt: now()}
	err := s.must(ctx, http.MethodPut, "/"+acl.ConversationsIndex+"/_create/"+c.ID+"?refresh=true",
		map[string]string{"user": user, "title": c.Title, "updated_at": c.UpdatedAt})
	return c, err
}

type convDoc struct {
	User      string `json:"user"`
	Title     string `json:"title"`
	UpdatedAt string `json:"updated_at"`
	Usage
}

// Get returns the conversation if user owns it, else ErrNotFound.
func (s *Store) Get(ctx context.Context, user, id string) (Conversation, error) {
	if id == "" || strings.ContainsAny(id, "/?#% ") {
		return Conversation{}, ErrNotFound
	}
	code, b, err := s.do(ctx, http.MethodGet, "/"+acl.ConversationsIndex+"/_doc/"+url.PathEscape(id), nil)
	if err != nil {
		return Conversation{}, err
	}
	if code == http.StatusNotFound {
		return Conversation{}, ErrNotFound
	}
	if code != http.StatusOK {
		return Conversation{}, fmt.Errorf("get conversation: status %d", code)
	}
	var r struct {
		Source convDoc `json:"_source"`
	}
	if err := json.Unmarshal(b, &r); err != nil {
		return Conversation{}, err
	}
	if r.Source.User != user {
		return Conversation{}, ErrNotFound
	}
	return Conversation{ID: id, Title: r.Source.Title, UpdatedAt: r.Source.UpdatedAt, Usage: r.Source.Usage}, nil
}

// List returns user's conversations, most recent first.
func (s *Store) List(ctx context.Context, user string) ([]Conversation, error) {
	code, b, err := s.do(ctx, http.MethodPost, "/"+acl.ConversationsIndex+"/_search", map[string]any{
		"size":  100,
		"query": map[string]any{"term": map[string]string{"user": user}},
		"sort":  []map[string]string{{"updated_at": "desc"}},
	})
	if err != nil {
		return nil, err
	}
	if code != http.StatusOK {
		return nil, fmt.Errorf("list conversations: status %d", code)
	}
	var r struct {
		Hits struct {
			Hits []struct {
				ID     string  `json:"_id"`
				Source convDoc `json:"_source"`
			} `json:"hits"`
		} `json:"hits"`
	}
	if err := json.Unmarshal(b, &r); err != nil {
		return nil, err
	}
	out := make([]Conversation, 0, len(r.Hits.Hits))
	for _, h := range r.Hits.Hits {
		out = append(out, Conversation{ID: h.ID, Title: h.Source.Title, UpdatedAt: h.Source.UpdatedAt})
	}
	return out, nil
}

// Rename sets the title of user's conversation.
func (s *Store) Rename(ctx context.Context, user, id, title string) error {
	if _, err := s.Get(ctx, user, id); err != nil {
		return err
	}
	return s.must(ctx, http.MethodPost, "/"+acl.ConversationsIndex+"/_update/"+url.PathEscape(id)+"?refresh=true",
		map[string]any{"doc": map[string]string{"title": Mask(title)}})
}

// Messages returns the stored messages, oldest first, at most limit (the latest ones).
func (s *Store) Messages(ctx context.Context, user, id string, limit int) ([]Message, error) {
	code, b, err := s.do(ctx, http.MethodPost, "/"+acl.ConversationsStream+"/_search", map[string]any{
		"size": limit,
		"query": map[string]any{"bool": map[string]any{"filter": []any{
			map[string]any{"term": map[string]string{"conversation_id": id}},
			map[string]any{"term": map[string]string{"user": user}},
		}}},
		"sort": []map[string]string{{"@timestamp": "desc"}},
	})
	if err != nil {
		return nil, err
	}
	if code != http.StatusOK {
		return nil, fmt.Errorf("list messages: status %d", code)
	}
	var r struct {
		Hits struct {
			Hits []struct {
				Source Message `json:"_source"`
			} `json:"hits"`
		} `json:"hits"`
	}
	if err := json.Unmarshal(b, &r); err != nil {
		return nil, err
	}
	out := make([]Message, 0, len(r.Hits.Hits))
	for i := len(r.Hits.Hits) - 1; i >= 0; i-- {
		out = append(out, r.Hits.Hits[i].Source)
	}
	return out, nil
}

// Append writes messages (already masked by the caller via Mask), bumps
// updated_at and adds u to the conversation's running usage.
func (s *Store) Append(ctx context.Context, user, id string, u Usage, msgs ...Message) error {
	for i, m := range msgs {
		m.ConversationID, m.User = id, user
		// +i keeps user message before assistant message on equal clocks.
		m.Timestamp = time.Now().UTC().Add(time.Duration(i) * time.Millisecond).Format(time.RFC3339Nano)
		if err := s.must(ctx, http.MethodPost, "/"+acl.ConversationsStream+"/_doc?refresh=true", m); err != nil {
			return err
		}
	}
	return s.must(ctx, http.MethodPost, "/"+acl.ConversationsIndex+"/_update/"+url.PathEscape(id)+"?refresh=true",
		map[string]any{"script": map[string]any{
			// A script, not a read-modify-write: a concurrent turn must not lose its add.
			"lang": "painless",
			"source": "ctx._source.updated_at = params.now;" +
				"ctx._source.tools = (ctx._source.tools == null ? 0 : ctx._source.tools) + params.tools;" +
				"ctx._source.docs = (ctx._source.docs == null ? 0 : ctx._source.docs) + params.docs;" +
				"ctx._source.tokens = (ctx._source.tokens == null ? 0 : ctx._source.tokens) + params.tokens;",
			"params": map[string]any{"now": now(), "tools": u.Tools, "docs": u.Docs, "tokens": u.Tokens},
		}})
}
