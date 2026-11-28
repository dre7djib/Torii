package ask

import (
	"strings"
	"testing"
)

const rawQ = "FROM equipe-a-sample | LIMIT 10"
const statsQ = "FROM equipe-a-sample | STATS c = COUNT(*)"

func esqlCall(id, q string) string {
	return toolCallMsg(id, "run_esql", map[string]string{"query": q})
}

func TestBudgetTurnToolCap(t *testing.T) {
	f := newFakes(t, esqlCall("1", statsQ), esqlCall("2", statsQ), answer("x"))
	f.h.Budget = &Budget{Turn: Caps{ToolCalls: 1}}
	_, out := f.post(`{"question":"q"}`)
	if len(f.queries) != 1 || !strings.Contains(out.Error, "budget") {
		t.Fatalf("queries %v out %+v", f.queries, out)
	}
}

func TestBudgetStatsFirst(t *testing.T) {
	f := newFakes(t, esqlCall("1", "FROM equipe-a-sample"), esqlCall("2", statsQ), esqlCall("3", rawQ), answer("ok"))
	f.h.Budget = &Budget{}
	_, out := f.post(`{"question":"q"}`)
	if len(f.queries) != 0 || !strings.Contains(out.Error, "STATS") {
		t.Fatalf("raw before STATS must stop: queries %v out %+v", f.queries, out)
	}

	f = newFakes(t, esqlCall("2", statsQ), esqlCall("3", rawQ), answer("ok"))
	f.h.Budget = &Budget{}
	_, out = f.post(`{"question":"q"}`)
	if len(f.queries) != 2 || out.Error != "" || out.Answer != "ok" {
		t.Fatalf("queries %v out %+v", f.queries, out)
	}
}

func TestBudgetLimitRules(t *testing.T) {
	for name, q := range map[string]string{"no limit": "FROM equipe-a-sample", "over remaining": "FROM equipe-a-sample | LIMIT 6"} {
		f := newFakes(t, esqlCall("1", statsQ), esqlCall("2", q), answer("ok"))
		f.h.Budget = &Budget{Turn: Caps{Documents: 5}}
		_, out := f.post(`{"question":"q"}`)
		if len(f.queries) != 1 || out.Error == "" {
			t.Fatalf("%s: queries %v out %+v", name, f.queries, out)
		}
	}
}

func TestBudgetConversationCumulates(t *testing.T) {
	f := newFakes(t, esqlCall("1", statsQ), answer("a"), answer("b"))
	f.h.Budget = &Budget{Conversation: Caps{ToolCalls: 1}}
	_, store := newConvFake(t)
	f.h.Store = store
	_, c := f.api("POST", ConversationsPath, `{"title":"t"}`, "alice")
	id := c["id"].(string)

	_, out := f.post(`{"question":"one","conversation_id":"` + id + `"}`)
	if out.Error != "" || len(f.queries) != 1 {
		t.Fatalf("turn 1: %v %+v", f.queries, out)
	}
	// Second turn: the model asks for a tool, the stored cap is already reached.
	f2 := newFakes(t, esqlCall("2", statsQ))
	f2.h.Budget, f2.h.Store = f.h.Budget, store
	_, out = f2.post(`{"question":"two","conversation_id":"` + id + `"}`)
	if len(f2.queries) != 0 || !strings.Contains(out.Error, "conversation tool-call budget") {
		t.Fatalf("turn 2: %v %+v", f2.queries, out)
	}
}

func TestNoBudgetRawAllowed(t *testing.T) {
	f := newFakes(t, esqlCall("1", "FROM equipe-a-sample"), answer("ok"))
	_, out := f.post(`{"question":"q"}`)
	if len(f.queries) != 1 || out.Error != "" {
		t.Fatalf("%v %+v", f.queries, out)
	}
}
