#!/usr/bin/env bash
set -euo pipefail

echo ""
echo "=============================================="
echo "  My Space - Local Demo Launcher (macOS/Linux)"
echo "=============================================="
echo ""

if ! command -v java >/dev/null 2>&1; then
  echo "[ERROR] Java 21+ is required. Install JDK 21+ or run 'docker compose up --build'."
  exit 1
fi
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 20+ is required. Install Node.js or run 'docker compose up --build'."
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd "$FRONTEND_DIR" && npm install)
fi

chmod +x "$BACKEND_DIR/mvnw"

cleanup() {
  echo ""
  echo "Stopping My Space servers..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting Java Spring Boot backend (Demo Mode) on http://localhost:8080 ..."
(cd "$BACKEND_DIR" && APP_DEMO_ENABLED=true ./mvnw spring-boot:run -Dspring-boot.run.profiles=demo) &
BACKEND_PID=$!

echo "Starting React frontend on http://localhost:5173 ..."
(cd "$FRONTEND_DIR" && npm run dev) &
FRONTEND_PID=$!

echo ""
echo "My Space Demo is starting!"
echo "  App URL      : http://localhost:5173"
echo "  Demo Owner   : alex@myspace.demo / demo1234"
echo "  Demo Teammate: sam@myspace.demo  / demo1234"
echo ""
echo "Press Ctrl+C to stop both servers."

wait
