#!/usr/bin/env bash
# Runs a test command; if it fails, runs it once more. A pass on the second try is reported as flaky
# (a warning on the PR and a line in the job summary) instead of failing the build.
# Usage: .github/scripts/retry.sh "<label>" <command...>
label="$1"; shift
summary="${GITHUB_STEP_SUMMARY:-/dev/null}"
printf '| check | result |\n|---|---|\n' >> "$summary"
if "$@"; then
  echo "| $label | passed |" >> "$summary"
  exit 0
fi
echo "::warning title=Retrying $label::first run failed, trying once more"
if "$@"; then
  echo "::warning title=Flaky: $label::failed once, passed on retry. Please look into it."
  echo "| $label | **flaky** (passed on retry) |" >> "$summary"
  exit 0
fi
echo "::error title=Failed: $label::failed twice"
echo "| $label | **failed** twice |" >> "$summary"
exit 1
