#!/usr/bin/env bash
# Demo data seed, run after kibana-bootstrap (one-shot `seed` service).
# Recreates equipe-a-sample and equipe-b-sample from deploy/demo/data.
set -euo pipefail

ES_URL="http://elasticsearch:9200"
AUTH=(-u "elastic:${ELASTIC_PASSWORD}")

# Fixed corpus (J2-10): indices are recreated so a stale dynamic mapping
# cannot change a field type. Expected counts are recomputed from these files
# by internal/ask/questions_test.go.
MAPPING='{"mappings":{"properties":{"@timestamp":{"type":"date"},"host":{"type":"keyword"},"country":{"type":"keyword"},"service":{"type":"keyword"},"team":{"type":"keyword"},"status":{"type":"integer"},"message":{"type":"text"}}}}'

load() {
  local index="$1" file="$2"
  echo "Seed ${index}..."
  curl -sf -X DELETE "${AUTH[@]}" "${ES_URL}/${index}?ignore_unavailable=true" >/dev/null
  curl -sf -X PUT "${AUTH[@]}" -H "Content-Type: application/json" "${ES_URL}/${index}" -d "${MAPPING}" >/dev/null
  awk -v i="${index}" '{print "{\"index\":{\"_index\":\"" i "\"}}"; print}' "${file}" |
    curl -sf -X POST "${AUTH[@]}" -H "Content-Type: application/x-ndjson" \
      "${ES_URL}/_bulk?refresh=true" --data-binary @- | grep -q '"errors":false'
  echo "OK"
}

load equipe-a-sample /data/corpus-a.ndjson
load equipe-b-sample /data/corpus-b.ndjson

echo "Demo seed complete."
