#!/usr/bin/env bash
set -euo pipefail

REPO="IFVERSE/NEXOpsFlow"

gh auth login --hostname github.com --git-protocol https --web

set_secret() {
  local name="$1" optional="${2:-}" value
  if [[ "$optional" == "optional" ]]; then
    read -rsp "Enter $name (hidden) [Enter to skip]: " value
  else
    read -rsp "Enter $name (hidden): " value
  fi
  echo

  # strip stray whitespace/newlines from pasted values
  value="$(printf '%s' "$value" | tr -d '\r\n' | xargs)"

  if [[ -z "$value" ]]; then
    if [[ "$optional" == "optional" ]]; then
      echo "Skipped $name"; return 0
    fi
    echo "$name cannot be empty" >&2; return 1
  fi

  # value goes in via stdin, never as a command-line argument
  printf '%s' "$value" | gh secret set "$name" --repo "$REPO"
  echo "Saved $name"
  unset value
}

# Required
set_secret XAI_API_KEY
set_secret NEXOPS_DATABASE_URL            # restricted role, TLS (add ?sslmode=require)

# Optional: Examtice SEO and brief queues
set_secret SUPABASE_URL optional
set_secret SUPABASE_SERVICE_ROLE_KEY optional
set_secret EXAMTICE_ORG_ID optional

# Verify (names only), trigger a run, and check it
gh secret list --repo "$REPO"
gh workflow run background-agents.yml --repo "$REPO"
sleep 5
gh run list --workflow background-agents.yml --repo "$REPO" --limit 5
