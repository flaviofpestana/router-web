#!/bin/sh
set -eu
umask 077

source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
install_dir=${XDG_DATA_HOME:-"$HOME/.local/share"}/router-web
service=0
while [ "$#" -gt 0 ]; do
  case "$1" in
    --source) shift; [ "$#" -gt 0 ] || exit 2; source_dir=$(CDPATH= cd -- "$1" && pwd) ;;
    --destination) shift; [ "$#" -gt 0 ] || exit 2; install_dir=$1 ;;
    --service) service=1 ;;
    *) echo 'Usage: install.sh [--source extracted-release] [--destination directory] [--service]' >&2; exit 2 ;;
  esac
  shift
done

os=$(uname -s)
arch=$(uname -m)
case "$os:$arch" in
  Linux:x86_64|Linux:amd64) target=linux-x64 ;;
  Darwin:arm64|Darwin:aarch64) target=darwin-arm64 ;;
  Darwin:x86_64|Darwin:amd64) target=darwin-x64 ;;
  *) echo 'Unsupported Router Web release target.' >&2; exit 1 ;;
esac
[ -f "$source_dir/SHA256SUMS" ] && [ ! -L "$source_dir/SHA256SUMS" ]
(
  cd "$source_dir"
  awk '
    NF != 2 || length($1) != 64 || $1 ~ /[^0-9a-f]/ ||
      ($2 != ".env.example" && $2 !~ /^[A-Za-z0-9][A-Za-z0-9._-]*$/) || seen[$2]++ { bad=1 }
    END { exit (bad || !seen["router-web"] || !seen["router-web-chatgpt-bridge"] ||
      !seen[".env.example"] || !seen["RELEASE-MANIFEST.json"] || !seen["install.sh"] || !seen["install.ps1"]) }
  ' SHA256SUMS
  while read -r checksum file; do [ -f "$file" ] && [ ! -L "$file" ] || exit 1; done < SHA256SUMS
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum -c SHA256SUMS
  else
    shasum -a 256 -c SHA256SUMS
  fi
  grep -Eq '"target"[[:space:]]*:[[:space:]]*"'"$target"'"' RELEASE-MANIFEST.json
)

if [ "$os" = Darwin ]; then
  if [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ] ||
     [ -x "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]; then
    echo 'Google Chrome found.'
  else
    echo 'Google Chrome was not found in Applications. Install it before setting up Web providers.'
  fi
else
  if command -v google-chrome >/dev/null 2>&1 || command -v google-chrome-stable >/dev/null 2>&1 ||
     command -v chromium >/dev/null 2>&1 || command -v chromium-browser >/dev/null 2>&1; then
    echo 'A local Chromium browser was found.'
  else
    echo 'A local Chromium browser was not found. For WSL2, configure the dedicated Windows Chrome CDP endpoint if applicable.'
  fi
fi

mkdir -p "$install_dir"
install_dir=$(CDPATH= cd -- "$install_dir" && pwd)
stage=$(mktemp -d "$install_dir/.install.XXXXXXXX")
trap 'rm -f "$stage/router-web" "$stage/router-web-chatgpt-bridge" "$stage/service"; rmdir "$stage"' EXIT
install -m 700 "$source_dir/router-web" "$stage/router-web"
install -m 700 "$source_dir/router-web-chatgpt-bridge" "$stage/router-web-chatgpt-bridge"
mv -f "$stage/router-web" "$install_dir/router-web"
mv -f "$stage/router-web-chatgpt-bridge" "$install_dir/router-web-chatgpt-bridge"
if [ ! -e "$install_dir/.env" ] && [ ! -L "$install_dir/.env" ]; then
  (set -C; cat "$source_dir/.env.example" > "$install_dir/.env")
fi

if [ "$service" -eq 1 ]; then
  if [ "$os" = Darwin ]; then
    gui="gui/$(id -u)"
    launchctl print "$gui" >/dev/null
    unit="$HOME/Library/LaunchAgents/com.router-web.agent.plist"
    mkdir -p "$(dirname -- "$unit")"
    "$install_dir/router-web" service-template darwin "$install_dir" > "$stage/service"
    plutil -lint "$stage/service" >/dev/null
    if [ -e "$unit" ]; then
      cmp -s "$unit" "$stage/service" || { echo 'A different LaunchAgent already exists.' >&2; exit 1; }
    else
      (set -C; cat "$stage/service" > "$unit")
    fi
    if launchctl print "$gui/com.router-web.agent" >/dev/null 2>&1; then
      launchctl kickstart -k "$gui/com.router-web.agent"
    else
      launchctl bootstrap "$gui" "$unit"
    fi
  else
    systemctl --user show-environment >/dev/null
    unit="${XDG_CONFIG_HOME:-"$HOME/.config"}/systemd/user/router-web.service"
    mkdir -p "$(dirname -- "$unit")"
    "$install_dir/router-web" service-template linux "$install_dir" > "$stage/service"
    if [ -e "$unit" ]; then
      cmp -s "$unit" "$stage/service" || { echo 'A different Router Web user unit already exists.' >&2; exit 1; }
    else
      (set -C; cat "$stage/service" > "$unit")
    fi
    systemctl --user daemon-reload
    systemctl --user enable router-web.service
    systemctl --user restart router-web.service
  fi
fi
printf 'Router Web installed (%s). Service endpoint: http://127.0.0.1:17844\n' "$target"
