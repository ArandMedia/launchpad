#!/bin/bash
set -euo pipefail

source_dir="$(cd "$(dirname "$0")" && pwd)"
app_path="${1:?Provide the destination path for LaunchPAD Reminders.app}"
if [[ "$app_path" != /* || "$app_path" != *.app || -e "$app_path" ]]; then
  printf '%s\n' "Use a new absolute .app path." >&2
  exit 1
fi

build_dir="$(mktemp -d)"
trap 'rm -rf "$build_dir"' EXIT
app="$build_dir/LaunchPAD Reminders.app"
mkdir -p "$app/Contents/MacOS"
cp "$source_dir/Info.plist" "$app/Contents/Info.plist"
swiftc -parse-as-library -O -target "$(uname -m)-apple-macos14.0" \
  "$source_dir/LaunchPADReminders.swift" -o "$app/Contents/MacOS/LaunchPADReminders"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
mkdir -p "$(dirname "$app_path")"
mv "$app" "$app_path"
