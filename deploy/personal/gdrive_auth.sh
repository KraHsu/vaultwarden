#!/usr/bin/env bash
set -euo pipefail
# Run via SSH tunnel from a desktop machine with a browser:
#   ssh -t -L 53682:127.0.0.1:53682 -o HostKeyAlias=110.42.53.232 -p 22222 charles@100.124.114.9 sudo bash /mnt/storage/vaultwarden/gdrive_auth.sh
mountpoint -q /mnt/storage
base=/mnt/storage/vaultwarden
install -d -m 700 "$base/gdrive"
umask 077

if [ -f "$base/gdrive/gdrive.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$base/gdrive/gdrive.env"
  set +a
fi

export RCLONE_CONFIG="${RCLONE_CONFIG:-$base/gdrive/rclone.conf}"
proxy="${GDRIVE_PROXY:-socks5://100.97.118.18:1080}"
if [ -n "$proxy" ]; then
  export HTTP_PROXY="$proxy"
  export HTTPS_PROXY="$proxy"
  export ALL_PROXY="$proxy"
fi

rclone config create gdrive drive scope=drive.file config_is_local=true
chown root:root "$RCLONE_CONFIG"
chmod 600 "$RCLONE_CONFIG"

systemctl enable --now vaultwarden-gdrive.timer
echo "Google Drive authorized. Starting initial offsite backup sync in background..."
systemctl start --no-block vaultwarden-gdrive.service
systemctl status vaultwarden-gdrive.service --no-pager || true
