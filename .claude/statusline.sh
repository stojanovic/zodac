#!/bin/bash

input=$(cat)

used=$(echo "$input" | jq -r '.context_window.used_percentage // empty')
model=$(echo "$input" | jq -r '.model.display_name // "unknown"')
project_dir=$(echo "$input" | jq -r '.workspace.project_dir // empty')
session=$(echo "$input" | jq -r '.session_id // empty')

# Write to project-specific file. The session id is here so `pnpm decision add` can
# stamp ticker entries with it: the status line is the only part of this that is told it.
if [ -n "$project_dir" ]; then
  mkdir -p "$project_dir/tmp"
  jq -nc --arg m "$model" --arg c "$used" --arg s "$session" \
    '{model: $m, context: $c, session: $s}' > "$project_dir/tmp/claude.json"
fi

# Output for Claude Code's status line
RESET=$'\033[0m'; DIM=$'\033[2m'; BOLD=$'\033[1m'
CYAN=$'\033[36m'; GREEN=$'\033[32m'; YELLOW=$'\033[33m'; RED=$'\033[31m'
ORANGE=$'\033[38;5;208m'

# Model color: Fable and Haiku orange, everything else cyan
case "$model" in
  *Fable*|*Haiku*) model_color=$ORANGE ;;
  *)               model_color=$CYAN ;;
esac

# Context color: green, yellow at 80+, red at 90+
pct=$(LC_NUMERIC=C printf '%.0f' "${used:-0}")

if   [ "$pct" -ge 90 ]; then color=$RED
elif [ "$pct" -ge 80 ]; then color=$YELLOW
else                         color=$GREEN
fi

# 10-cell progress bar
filled=$(( pct / 10 )); [ "$filled" -gt 10 ] && filled=10
bar=""
for ((i = 0; i < 10; i++)); do
  if [ "$i" -lt "$filled" ]; then bar+="█"; else bar+="░"; fi
done

sep="${DIM} │ ${RESET}"
line="${BOLD}${model_color}${model}${RESET}${sep}${DIM}ctx${RESET} ${color}${bar} ${pct}%${RESET}"

# --- Decision ticker -------------------------------------------------------
# What this session just decided on your behalf, for DECISION_TICKER_TTL_MIN minutes.
# Entries are scoped to the session id and expire on their own, so a decision from the
# previous task never lingers into the next one. The permanent record is the log; this is
# the announcement. Rendered in jq rather than node to keep every status line render cheap.
ticker="$project_dir/tmp/decision-ticker.json"
ttl_min=${DECISION_TICKER_TTL_MIN:-10}
# Same fallback as scripts/decision-ticker.mjs, so both sides agree on what has expired.
case "$ttl_min" in '' | *[!0-9]* | 0) ttl_min=10 ;; esac
now_s=$(date +%s)

if [ -n "$session" ] && [ -s "$ticker" ]; then
  live=$(jq -c --arg s "$session" --argjson ttl "$ttl_min" --argjson now "$now_s" '
    [ .[]
      | select(.session == $s)
      | select(((.shown_at // .at) | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601) > ($now - $ttl * 60))
    ]' "$ticker" 2>/dev/null)

  count=$(echo "${live:-[]}" | jq 'length' 2>/dev/null || echo 0)

  if [ "${count:-0}" -gt 0 ]; then
    # Rotate through them, newest first, one every 4 seconds. The age comes back with the
    # entry as tab-separated fields, so the bar never parses a date in bash.
    idx=$(( (now_s / 4) % count ))
    entry=$(echo "$live" | jq -r --argjson i "$idx" --argjson now "$now_s" '
      sort_by(.shown_at // .at) | reverse | .[$i]
      | [ .class, .title, ($now - (.at | sub("\\.[0-9]+Z$"; "Z") | fromdateiso8601)) ]
      | @tsv')
    IFS=$'\t' read -r dclass dtitle dage <<< "$entry"

    # Salience tracks what it costs to put right: an agent closing Repair is routine,
    # anything higher wants your eyes.
    case "$dclass" in
      answer)  dcolor=$RED;    dlabel="Answer"  ;;
      migrate) dcolor=$YELLOW; dlabel="Migrate" ;;
      repair)  dcolor=$GREEN;  dlabel="Repair"  ;;
      *)       dcolor=$DIM;    dlabel="$dclass" ;;
    esac

    # "just now" for the first minute, then whole minutes. The ttl is usually 10, but it
    # is configurable, so hours are handled rather than printed as "127m ago".
    if   [ "${dage:-0}" -lt 60 ];  then dwhen="just now"
    elif [ "$dage" -lt 3600 ];     then dwhen="$(( dage / 60 ))m ago"
    else                                dwhen="$(( dage / 3600 ))h ago"
    fi

    # Keep the bar on one line on a narrow terminal.
    max=44
    if [ "${#dtitle}" -gt "$max" ]; then
      dtitle="${dtitle:0:$((max - 1))}…"
    fi

    more=""
    if [ "$count" -gt 1 ]; then
      more="${DIM} ($((idx + 1))/${count})${RESET}"
    fi

    line+="${sep}${DIM}Decision made:${RESET} ${dcolor}${dlabel}${RESET} ${DIM}·${RESET} ${dtitle} ${DIM}· ${dwhen}${RESET}${more}"
  fi
fi

printf '%s\n' "$line"
