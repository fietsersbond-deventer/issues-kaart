#!/usr/bin/env bash
# Draait stress/bezoekers.yml met Artillery in Docker.
#
# Gebruik:
#   TARGETS=http://localhost:3000 bash stress/artillery.sh [omgeving] [extra artillery-opties]
#
# omgeving: smoke (standaard), load, stress of instances.
# TARGETS: een of meer basis-URL's, kommagescheiden.
# TARGETS_FILE: in plaats van TARGETS een bestand met één URL per regel,
#   bijvoorbeeld stress/targets/productie.txt.
# Rapporten (JSON) komen in .data/stress/.
set -euo pipefail

environment="${1:-smoke}"
shift || true

if [ -n "${TARGETS_FILE:-}" ]; then
  TARGETS="$(grep -vE '^\s*(#|$)' "$TARGETS_FILE" | paste -sd, -)"
  export TARGETS
fi

if [ -z "${TARGETS:-}" ]; then
  echo "Stel TARGETS of TARGETS_FILE in, bijvoorbeeld TARGETS=http://localhost:3000." >&2
  exit 1
fi

image="${ARTILLERY_IMAGE:-artilleryio/artillery:2.0.34}"
stress_dir="$(cd "$(dirname "$0")" && pwd)"
reports_dir="$stress_dir/../.data/stress"
mkdir -p "$reports_dir"
reports_dir="$(cd "$reports_dir" && pwd)"
report="${REPORT:-$environment-$(date +%Y%m%d-%H%M%S).json}"

# --network host: localhost in de container is de host, ook voor lokale instanties.
docker run --rm \
  --network host \
  --user "$(id -u):$(id -g)" \
  -e HOME=/tmp \
  -e ARTILLERY_DISABLE_TELEMETRY=true \
  -e TARGETS \
  -e ARRIVAL_COUNT \
  -e DURATION \
  -v "$stress_dir:/scripts:ro" \
  -v "$reports_dir:/reports" \
  "$image" \
  run \
  --environment "$environment" \
  --target "${TARGETS%%,*}" \
  --output "/reports/$report" \
  "$@" \
  /scripts/bezoekers.yml

echo "Rapport: $reports_dir/$report"
