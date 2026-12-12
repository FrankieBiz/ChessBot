#!/usr/bin/env bash
# UI slop gate: blocks a short list of UI patterns the design rules in .impeccable.md rule out.
#
#   inline-style    style="..." attributes (or setAttribute("style", ...)) in HTML and JS templates
#   black-white     raw #000000 / #ffffff (and the #000 / #fff shorthands)
#   banned-font     Inter, Roboto or Arial named in a font declaration
#   cursor-none     cursor: none
#   reduced-motion  a CSS or HTML file with transitions or animations but no prefers-reduced-motion query
#
# Usage:
#   scripts/ui-slop-gate.sh                    scan the app's UI files; fail only on findings not in the baseline
#   scripts/ui-slop-gate.sh --no-baseline      fail on every finding
#   scripts/ui-slop-gate.sh --report-only      print findings, always exit 0
#   scripts/ui-slop-gate.sh --update-baseline  record the current findings as the baseline
#   scripts/ui-slop-gate.sh [options] PATH...  scan these files or directories (relative to the repo root) instead
#
# The baseline (scripts/ui-slop-gate.baseline) lists findings that were already in the code when the gate
# was added. Entries match on rule, file and the trimmed line text, not the line number, so edits elsewhere
# in a file do not break it. Fixing a baselined line and then running --update-baseline shrinks the list.
#
# Uses ripgrep when it is installed and grep -E otherwise. UI_SLOP_GATE_ENGINE=grep|rg forces one.
# Exit codes: 0 clean, 1 findings, 2 usage or search error.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASELINE="$ROOT/scripts/ui-slop-gate.baseline"
use_baseline=1
report_only=0
update_baseline=0
paths=()

while [ $# -gt 0 ]; do
  case "$1" in
    --no-baseline) use_baseline=0 ;;
    --baseline) shift; BASELINE="${1:?--baseline needs a file}" ;;
    --report-only) report_only=1 ;;
    --update-baseline) update_baseline=1 ;;
    -h|--help) sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    --) shift; paths+=("$@"); break ;;
    -*) echo "ui-slop-gate: unknown option $1" >&2; exit 2 ;;
    *) paths+=("$1") ;;
  esac
  shift
done

engine="${UI_SLOP_GATE_ENGINE:-}"
if [ -z "$engine" ]; then
  if command -v rg >/dev/null 2>&1; then engine=rg; else engine=grep; fi
fi
case "$engine" in
  rg) command -v rg >/dev/null 2>&1 || { echo "ui-slop-gate: rg not found" >&2; exit 2; } ;;
  grep) ;;
  *) echo "ui-slop-gate: UI_SLOP_GATE_ENGINE must be rg or grep" >&2; exit 2 ;;
esac

UI_EXT='\.(html?|css|js|mjs|cjs|jsx|ts|tsx|vue|svelte)$'
# Generated, vendored, test and tooling files are not app UI.
SKIP_PATH='^(node_modules|vendor|dist|tests|scripts|docs|research|graphify-out)/|-data\.js$'

cd "$ROOT"

files=()
if [ ${#paths[@]} -eq 0 ]; then
  if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    list="$(git ls-files -co --exclude-standard)"
  else
    list="$(find . -type f -not -path './.git/*' | sed 's|^\./||')"
  fi
  while IFS= read -r f; do
    [ -n "$f" ] && [ -f "$f" ] && files+=("$f")
  done < <(printf '%s\n' "$list" | grep -E "$UI_EXT" | grep -Ev "$SKIP_PATH" | LC_ALL=C sort)
else
  for p in "${paths[@]}"; do
    if [ -d "$p" ]; then
      while IFS= read -r f; do files+=("$f"); done < <(find "$p" -type f | grep -E "$UI_EXT" | LC_ALL=C sort)
    elif [ -f "$p" ]; then
      files+=("$p")
    else
      echo "ui-slop-gate: no such file or directory: $p" >&2
      exit 2
    fi
  done
fi

# search PATTERN FILE... prints file:line:text for every matching line (case-insensitive).
search() {
  local pattern="$1"; shift
  [ $# -gt 0 ] || return 0
  local status=0
  if [ "$engine" = rg ]; then
    rg --no-config --sort path --color never --no-heading --with-filename --line-number --ignore-case -e "$pattern" -- "$@" || status=$?
  else
    grep --color=never -H -n -i -E -e "$pattern" -- "$@" || status=$?
  fi
  [ "$status" -le 1 ] || { echo "ui-slop-gate: $engine failed (exit $status)" >&2; exit 2; }
}

# Patterns use POSIX classes so ripgrep and grep -E read them the same way.
P_INLINE_STYLE='(^|[^.[:alnum:]_-])style=(\\?["'"'"'`]|\{)|setAttribute\([[:space:]]*\\?["'"'"']style\\?["'"'"']'
# Setting a style property from script writes a style attribute on the element, so it counts as inline style.
P_STYLE_PROPERTY='\.style\.setProperty[[:space:]]*\('
P_BLACK_WHITE='#(000000|ffffff|000|fff)\b'
P_BANNED_FONT='font[[:alnum:]_-]*[[:space:]]*[:=].*\b(inter|roboto|arial)\b'
P_CURSOR_NONE='(^|[^[:alnum:]_-])cursor[[:space:]]*[:=][[:space:]]*\\?["'"'"']?none\b'
P_MOTION='(^|[[:space:];{])(-webkit-|-moz-)?(transition|animation)(-[a-z-]+)?[[:space:]]*:|@keyframes'
P_MOTION_OFF=':[[:space:]]*none[[:space:]]*(!important)?[[:space:]]*(;|\}|$)'

markup=(); styles=()
for f in ${files[@]+"${files[@]}"}; do
  case "$f" in
    *.css) styles+=("$f") ;;
    *.html|*.htm|*.vue|*.svelte) styles+=("$f"); markup+=("$f") ;;
    *) markup+=("$f") ;;
  esac
done

found="$(mktemp)"
trap 'rm -f "$found"' EXIT

# emit RULE MESSAGE: turns file:line:text on stdin into tab-separated rule, file, line, message, text.
emit() {
  awk -v rule="$1" -v msg="$2" '{
    file = $0; sub(/:.*/, "", file)
    rest = substr($0, length(file) + 2)
    line = rest; sub(/:.*/, "", line)
    text = substr(rest, length(line) + 2)
    gsub(/\t/, " ", text); sub(/^[ ]+/, "", text); sub(/[ \r]+$/, "", text)
    printf "%s\t%s\t%s\t%s\t%s\n", rule, file, line, msg, text
  }' >> "$found"
}

search "$P_INLINE_STYLE" ${markup[@]+"${markup[@]}"} | emit inline-style "inline style attribute; use a class and the CSS tokens"
search "$P_STYLE_PROPERTY" ${markup[@]+"${markup[@]}"} | emit inline-style "style.setProperty writes a style attribute; use a class or data attribute"
search "$P_BLACK_WHITE" ${files[@]+"${files[@]}"} | emit black-white "raw pure black or white; use a palette token"
search "$P_BANNED_FONT" ${files[@]+"${files[@]}"} | emit banned-font "Inter, Roboto or Arial in a font stack"
search "$P_CURSOR_NONE" ${files[@]+"${files[@]}"} | emit cursor-none "cursor: none hides the pointer"

# reduced-motion is a per-file rule: report the first transition or animation in a file with no
# prefers-reduced-motion query. "transition: none" and "animation: none" do not count as motion.
if [ ${#styles[@]} -gt 0 ]; then
  calm="$(search 'prefers-reduced-motion' "${styles[@]}" | awk '{ f = $0; sub(/:.*/, "", f); print f }' | LC_ALL=C sort -u)"
  search "$P_MOTION" "${styles[@]}" | grep -Ev "$P_MOTION_OFF" | awk -v calm="$calm" '
    BEGIN { n = split(calm, list, "\n"); for (i = 1; i <= n; i++) if (list[i] != "") ok[list[i]] = 1 }
    { f = $0; sub(/:.*/, "", f); if (!(f in ok) && !(f in seen)) { seen[f] = 1; print } }
  ' | emit reduced-motion "transitions or animations with no prefers-reduced-motion query in this file" || true
fi

# The baseline key ignores line numbers. A reduced-motion finding keys on the file alone.
keyed="$(awk -F'\t' 'BEGIN { OFS = "\t" } { text = ($1 == "reduced-motion") ? "" : $5; print $1, $2, text }' "$found")"

if [ "$update_baseline" -eq 1 ]; then
  {
    echo "# UI slop gate baseline: findings already in the code when the gate was added."
    echo "# Format: rule<TAB>file<TAB>trimmed line text. Regenerate with: npm run ui:gate -- --update-baseline"
    [ -n "$keyed" ] && printf '%s\n' "$keyed" | LC_ALL=C sort
  } > "$BASELINE"
  echo "ui-slop-gate: wrote $(printf '%s' "$keyed" | grep -c . || true) baseline entries to ${BASELINE#"$ROOT"/}"
  exit 0
fi

base_file=/dev/null
if [ "$use_baseline" -eq 1 ] && [ -f "$BASELINE" ]; then base_file="$BASELINE"; fi

# Each baseline entry absorbs one matching finding; whatever is left over is new.
result="$(awk -F'\t' -v base="$base_file" '
  FILENAME == base { if ($0 !~ /^#/ && $0 != "") allowance[$0]++; next }
  {
    key = $1 "\t" $2 "\t" (($1 == "reduced-motion") ? "" : $5)
    if (allowance[key] > 0) { allowance[key]--; known++; next }
    printf "%s:%s: [%s] %s", $2, $3, $1, $4
    if ($5 != "" && $1 != "reduced-motion") printf ": %s", $5
    printf "\n"
    fresh++
  }
  END { printf "#counts\t%d\t%d\n", fresh + 0, known + 0 }
' "$base_file" "$found")"

counts="$(printf '%s\n' "$result" | tail -n 1)"
new_count="$(printf '%s' "$counts" | cut -f2)"
known_count="$(printf '%s' "$counts" | cut -f3)"
printf '%s\n' "$result" | sed '$d'

summary="ui-slop-gate ($engine): ${#files[@]} files, $new_count new finding(s)"
[ "$base_file" != /dev/null ] && summary="$summary, $known_count baselined"
echo "$summary"

if [ "$new_count" -gt 0 ] && [ "$report_only" -eq 0 ]; then
  exit 1
fi
exit 0
