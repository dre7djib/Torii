package conv

import "testing"

func TestMask(t *testing.T) {
	in := "mail a.b@corp.io from 192.168.1.20 with sk-abcdefghijklmnop1234 and Bearer abcdefghijklmnop.qrstuv"
	want := "mail *** from *** with *** and ***"
	if got := Mask(in); got != want {
		t.Fatalf("got %q", got)
	}
	if got := Mask("count errors in equipe-a-sample"); got != "count errors in equipe-a-sample" {
		t.Fatalf("plain text changed: %q", got)
	}
}
