#!/bin/sh
# Start der GrowAssistent-App. Unter dem Supervisor liegen die Daten in /data (bleibt bei Updates erhalten,
# ist im HA-Backup enthalten). Ohne Supervisor (normales Docker) ebenfalls /data – als Volume einhängen.
set -e
export GROWASSISTENT_DATA_DIR="${GROWASSISTENT_DATA_DIR:-/data}"
# Im Container auf allen Schnittstellen lauschen; Zugriff prüft der Server selbst (nur Ingress bzw. localhost)
export GROWASSISTENT_BIND="${GROWASSISTENT_BIND:-0.0.0.0}"
exec /app/growassistent-ha
