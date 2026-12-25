#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKER_DIR="$ROOT_DIR/worker"
FRONTEND_DIR="$ROOT_DIR/frontend"

WORKER_PORT="${WORKER_PORT:-8787}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

WORKER_PID=""
FRONTEND_PID=""

stop_tree() {
  local pid="$1"
  [[ -z "$pid" ]] && return 0

  # Recursively stop child processes first (e.g., wrangler -> cli.js -> workerd)
  if command -v pgrep >/dev/null 2>&1; then
    local child
    for child in $(pgrep -P "$pid" 2>/dev/null || true); do
      stop_tree "$child"
    done
  fi

  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM "$pid" 2>/dev/null || true
  fi
}

cleanup() {
  local exit_code=$?
  trap - INT TERM EXIT
  echo ""
  echo "🛑 Stopping Ahwa & Cyber Kings dev servers..."
  stop_tree "$FRONTEND_PID"
  stop_tree "$WORKER_PID"
  [[ -n "$FRONTEND_PID" ]] && wait "$FRONTEND_PID" 2>/dev/null || true
  [[ -n "$WORKER_PID" ]] && wait "$WORKER_PID" 2>/dev/null || true
  exit "$exit_code"
}

trap cleanup INT TERM EXIT

# 1. Verify toolchain
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "❌ Error: Node.js and npm are required (Node 20+ recommended)." >&2
  exit 1
fi

# 2. Ensure dependencies are installed
if [[ ! -d "$WORKER_DIR/node_modules" || ! -d "$FRONTEND_DIR/node_modules" ]]; then
  echo "📦 Installing dependencies (frontend & worker)..."
  npm --prefix "$ROOT_DIR" run install:all
fi

WRANGLER_BIN="$WORKER_DIR/node_modules/.bin/wrangler"
VITE_BIN="$FRONTEND_DIR/node_modules/.bin/vite"

# 3. Apply local D1 migrations (idempotent)
echo "🗄️  Applying local D1 migrations..."
(
  cd "$WORKER_DIR"
  "$WRANGLER_BIN" d1 migrations apply DB --local <<< "y"
)

# 4. Start Cloudflare Worker (port 8787)
echo "⚡ Starting Cloudflare Worker on http://127.0.0.1:${WORKER_PORT}..."
(
  cd "$WORKER_DIR"
  exec "$WRANGLER_BIN" dev --local --port "$WORKER_PORT" --ip 0.0.0.0
) &
WORKER_PID=$!

# Wait briefly for Worker health endpoint to come up
if command -v curl >/dev/null 2>&1; then
  for _ in $(seq 1 30); do
    if ! kill -0 "$WORKER_PID" 2>/dev/null; then
      echo "❌ Worker exited unexpectedly during startup." >&2
      exit 1
    fi
    if curl -fsS "http://127.0.0.1:${WORKER_PORT}/api/health" >/dev/null 2>&1; then
      echo "✅ Worker ready at http://127.0.0.1:${WORKER_PORT}/api/health"
      break
    fi
    sleep 0.5
  done
fi

# 5. Start Vite Frontend (port 5173)
echo "🎮 Starting Vite Frontend on http://localhost:${FRONTEND_PORT}..."
(
  cd "$FRONTEND_DIR"
  exec "$VITE_BIN" --host 0.0.0.0 --port "$FRONTEND_PORT"
) &
FRONTEND_PID=$!

echo ""
echo "================================================================"
echo " ☕🎮 قهوة وسايبر — Ahwa & Cyber Kings (Local Dev Ready)"
echo "----------------------------------------------------------------"
echo " 🌐 Game UI:       http://localhost:${FRONTEND_PORT}"
echo " ⚡ Worker API:    http://localhost:${WORKER_PORT}/api/health"
echo " 🔐 Admin Secret:  ahwa-admin-local-secret (or dev-admin-secret)"
echo " ℹ️  Press Ctrl+C to stop both servers cleanly."
echo "================================================================"
echo ""

# Wait until either process exits
wait -n "$WORKER_PID" "$FRONTEND_PID"
