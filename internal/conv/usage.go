package conv

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"

	"proxy/internal/acl"
)

// QuestionCount is one frequent question.
type QuestionCount struct {
	Question string `json:"question"`
	Count    int    `json:"count"`
}

// TeamTokens is the tokens spent by one team.
type TeamTokens struct {
	Team   string `json:"team"`
	Tokens int    `json:"tokens"`
}

// Queries counts generated queries; Rate is failed / (ran + failed).
type Queries struct {
	Ran    int     `json:"ran"`
	Failed int     `json:"failed"`
	Rate   float64 `json:"rate"`
}

// UsageReport is the J2-17 admin view, computed over every stored message.
type UsageReport struct {
	Questions    []QuestionCount `json:"questions"`
	Queries      Queries         `json:"queries"`
	TokensByTeam []TeamTokens    `json:"tokens_by_team"`
}

// Usage aggregates the message stream. Messages stored before J2-17 lack the
// fields and are not counted.
func (s *Store) Usage(ctx context.Context) (UsageReport, error) {
	code, b, err := s.do(ctx, http.MethodPost, "/"+acl.ConversationsStream+"/_search", map[string]any{
		"size": 0,
		"aggs": map[string]any{
			"questions": map[string]any{"terms": map[string]any{"field": "question", "size": 10}},
			"ran":       map[string]any{"sum": map[string]string{"field": "ran"}},
			"failed":    map[string]any{"sum": map[string]string{"field": "failed"}},
			"teams": map[string]any{
				// shortcut: first 100 teams by volume, raise if more teams exist.
				"terms": map[string]any{"field": "teams", "size": 100},
				"aggs":  map[string]any{"tokens": map[string]any{"sum": map[string]string{"field": "tokens"}}},
			},
		},
	})
	if err != nil {
		return UsageReport{}, err
	}
	if code != http.StatusOK {
		return UsageReport{}, fmt.Errorf("usage: status %d", code)
	}
	var r struct {
		Aggs struct {
			Questions struct {
				Buckets []struct {
					Key   string `json:"key"`
					Count int    `json:"doc_count"`
				} `json:"buckets"`
			} `json:"questions"`
			Ran    struct{ Value float64 } `json:"ran"`
			Failed struct{ Value float64 } `json:"failed"`
			Teams  struct {
				Buckets []struct {
					Key    string                  `json:"key"`
					Tokens struct{ Value float64 } `json:"tokens"`
				} `json:"buckets"`
			} `json:"teams"`
		} `json:"aggregations"`
	}
	if err := json.Unmarshal(b, &r); err != nil {
		return UsageReport{}, err
	}
	out := UsageReport{Questions: []QuestionCount{}, TokensByTeam: []TeamTokens{}}
	for _, q := range r.Aggs.Questions.Buckets {
		out.Questions = append(out.Questions, QuestionCount{q.Key, q.Count})
	}
	for _, t := range r.Aggs.Teams.Buckets {
		out.TokensByTeam = append(out.TokensByTeam, TeamTokens{t.Key, int(t.Tokens.Value)})
	}
	out.Queries = Queries{Ran: int(r.Aggs.Ran.Value), Failed: int(r.Aggs.Failed.Value)}
	if n := out.Queries.Ran + out.Queries.Failed; n > 0 {
		out.Queries.Rate = float64(out.Queries.Failed) / float64(n)
	}
	return out, nil
}
