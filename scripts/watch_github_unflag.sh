#!/usr/bin/env bash
set -euo pipefail

REPO_URL="https://api.github.com/repos/bujiancheng219-rgb/pulseseeker"
PLIST_PATH="$HOME/Library/LaunchAgents/com.pulseseeker.github-watch.plist"
LOG_FILE="/Users/jacen/.gemini/antigravity/scratch/pulseseeker/scripts/github_watch.log"

HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$REPO_URL" || echo "000")
echo "$(date '+%Y-%m-%d %H:%M:%S') HTTP=$HTTP_CODE" >> "$LOG_FILE"

if [ "$HTTP_CODE" = "200" ]; then
  osascript -e 'display notification "bujiancheng219-rgb/pulseseeker 已恢复公开 (HTTP 200)，可以去 Superteam Earn 交稿啦！" with title "GitHub 已解封" sound name "Glass"'
  # Auto-disable after notifying once
  launchctl bootout "gui/$(id -u)" "$PLIST_PATH" 2>/dev/null || launchctl unload "$PLIST_PATH" 2>/dev/null || true
fi
