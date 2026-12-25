#!/usr/bin/env bash
# Git Bash helper: type a line that starts with "branch" and this creates
# prefix/component/short-description/xxxx, then checks it out.
#
# Usage:
#   branch feature/ add a csv export button on the licenses page
#   branch bugfix/ RoleDetail save button broken
#   branch hotfix/licenses/fix-timeout
#
# Prefixes: feature, bugfix, hotfix, release, chore
# A long description is summarized by Claude into a short component + task.
# Set BRANCH_SKIP_AI=1 to skip the AI call and use the local fallback.

BRANCH_PREFIXES="feature|bugfix|hotfix|release|chore"
BRANCH_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

branch_slug() {
	# Lowercase, keep letters/digits/dots, turn everything else into hyphens.
	printf '%s' "$1" \
		| tr '[:upper:]' '[:lower:]' \
		| sed -e 's/[^a-z0-9.]/-/g' -e 's/--*/-/g' -e 's/^-//' -e 's/-$//'
}

branch_suffix() {
	# 4 alphanumeric chars. Retry if the random read came back short.
	local suffix
	while true; do
		suffix="$(LC_ALL=C tr -dc 'a-z0-9' </dev/urandom | dd bs=4 count=1 2>/dev/null)"
		if [[ ${#suffix} -eq 4 ]]; then
			printf '%s' "$suffix"
			return 0
		fi
	done
}

branch_usage() {
	cat <<'EOF'
Create a git branch from a short command.

  branch <prefix> <description of the page and the work>

Prefixes: feature/  bugfix/  hotfix/  release/  chore/

Examples:
  branch feature/ add a csv export button on the licenses page
  branch bugfix/ the save button on RoleDetail is broken after the redesign
  branch chore/ scripts tidy helper

Result shape:
  feature/licenses/add-csv-export/a3k9
EOF
}

# Ask Claude to read the whole description and return component + short task.
# Prints two lines on success. Returns 1 if AI is skipped or fails.
branch_ai_summarize() {
	local description="$1"
	local script repo out component task

	if [[ "${BRANCH_SKIP_AI:-}" == "1" ]]; then
		return 1
	fi

	script="$BRANCH_SCRIPT_DIR/git-branch-summarize.mjs"
	if [[ ! -f "$script" ]]; then
		repo="$(git rev-parse --show-toplevel 2>/dev/null || true)"
		script="${repo}/scripts/git-branch-summarize.mjs"
	fi
	if [[ ! -f "$script" ]]; then
		return 1
	fi

	# Git Bash aliases `node` to `winpty node.exe`. That breaks captured output.
	# Call node.exe / command node so the summary can be read back.
	local node_bin="node.exe"
	if ! command -v node.exe >/dev/null 2>&1; then
		node_bin="node"
	fi
	out="$(command "$node_bin" "$script" "$description")" || return 1
	component="$(printf '%s\n' "$out" | sed -n '1p')"
	task="$(printf '%s\n' "$out" | sed -n '2p')"
	component="$(branch_slug "$component")"
	task="$(branch_slug "$task")"
	if [[ -z "$component" || -z "$task" ]]; then
		return 1
	fi
	printf '%s\n%s\n' "$component" "$task"
}

# Local fallback when AI is off or fails. Keeps the whole remaining text.
branch_fallback_parts() {
	local rest="$1"
	local component desc

	if [[ "$rest" == */* ]]; then
		component="${rest%%/*}"
		desc="${rest#*/}"
	else
		component="${rest%%[[:space:]]*}"
		if [[ "$rest" == *[[:space:]]* ]]; then
			desc="${rest#*[[:space:]]}"
		else
			desc=""
		fi
	fi

	component="$(branch_slug "$component")"
	desc="$(branch_slug "$desc")"
	if [[ -z "$component" || -z "$desc" ]]; then
		return 1
	fi
	printf '%s\n%s\n' "$component" "$desc"
}

# Parse "branch ..." args into a branch name. Does not create the branch.
branch_build_name() {
	local raw prefix rest component desc suffix name parts
	raw="$*"

	# Allow the keyword to be passed in, so `branch feature/ ...` and
	# `./scripts/git-branch.sh branch feature/ ...` both work.
	if [[ "$raw" =~ ^[Bb][Rr][Aa][Nn][Cc][Hh][[:space:]]+(.*)$ ]]; then
		raw="${BASH_REMATCH[1]}"
	fi

	raw="$(printf '%s' "$raw" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
	if [[ -z "$raw" || "$raw" == "-h" || "$raw" == "--help" ]]; then
		branch_usage >&2
		return 2
	fi

	# First token is the prefix, with or without a trailing slash.
	if [[ "$raw" =~ ^([A-Za-z]+)(/?)[[:space:]]*(.*)$ ]]; then
		prefix="$(printf '%s' "${BASH_REMATCH[1]}" | tr '[:upper:]' '[:lower:]')"
		rest="${BASH_REMATCH[3]}"
	elif [[ "$raw" =~ ^([A-Za-z]+)/(.+)$ ]]; then
		prefix="$(printf '%s' "${BASH_REMATCH[1]}" | tr '[:upper:]' '[:lower:]')"
		rest="${BASH_REMATCH[2]}"
	else
		echo "branch: start with a prefix: feature/, bugfix/, hotfix/, release/, or chore/" >&2
		return 1
	fi

	if [[ ! "$prefix" =~ ^($BRANCH_PREFIXES)$ ]]; then
		echo "branch: unknown prefix '$prefix'. Use feature/, bugfix/, hotfix/, release/, or chore/." >&2
		return 1
	fi

	rest="$(printf '%s' "$rest" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
	if [[ -z "$rest" ]]; then
		echo "branch: add a description of the page and the work." >&2
		branch_usage >&2
		return 1
	fi

	# Already-short slash names skip AI: licenses/fix-timeout
	if [[ "$rest" =~ ^[^[:space:]]+/[^[:space:]]+$ ]]; then
		parts="$(branch_fallback_parts "$rest")" || {
			echo "branch: add a component or page, then a short description." >&2
			return 1
		}
	elif parts="$(branch_ai_summarize "$rest")"; then
		:
	else
		echo "branch: AI summary unavailable, using a local fallback." >&2
		parts="$(branch_fallback_parts "$rest")" || {
			echo "branch: add a component or page, then a short description." >&2
			return 1
		}
	fi

	component="$(printf '%s\n' "$parts" | sed -n '1p')"
	desc="$(printf '%s\n' "$parts" | sed -n '2p')"
	suffix="$(branch_suffix)"
	name="${prefix}/${component}/${desc}/${suffix}"

	if ! git check-ref-format --branch "$name" >/dev/null 2>&1; then
		echo "branch: '$name' is not a valid git branch name." >&2
		return 1
	fi

	printf '%s' "$name"
}

branch() {
	local name dry_run=0 prefix_and_rest

	if [[ "${1:-}" == "--dry-run" ]]; then
		dry_run=1
		shift
	fi

	name="$(branch_build_name "$@")" || return $?

	if [[ "$dry_run" -eq 1 ]]; then
		printf '%s\n' "$name"
		return 0
	fi

	if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
		echo "branch: run this inside a git repo." >&2
		return 1
	fi

	# Rare: generated suffix already exists. Keep the summarized name, change only the suffix.
	local tries=0
	while git show-ref --verify --quiet "refs/heads/$name"; do
		tries=$((tries + 1))
		if [[ "$tries" -ge 8 ]]; then
			echo "branch: could not find a free suffix. Try again." >&2
			return 1
		fi
		prefix_and_rest="${name%/*}"
		name="${prefix_and_rest}/$(branch_suffix)"
	done

	git checkout -b "$name"
}

# Executed as a script, not sourced: run once and exit.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
	branch "$@"
fi
