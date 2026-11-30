# Personal deployment on rain

URL: `https://secret.krahsu.top`.

The 100 GB XFS data disk is mounted at `/mnt/storage`. Everything specific to the
vault is under `/mnt/storage/vaultwarden`: `data/` (SQLite, attachments, RSA key,
logs), `web/` (Vue build), `backups/`, environment and Compose files. The existing
Docker daemon still stores shared images/runtime metadata on the system disk.
Small systemd/logrotate/nginx configuration files are installed in system paths.

## Install / update

1. Build `personal-web` using the committed lockfile.
2. Stage `deploy/personal` as `personal/` and the frontend build as `dist/` on the
   data disk, then run `sudo bash personal/install.sh <staging-directory>`.
3. Review the nginx certificate paths and install `secret.krahsu.top.conf` in the
   existing 1Panel OpenResty `www/conf.d` directory; run `nginx -t` in its container
   before reloading. The existing blog wildcard certificate covers the vault too.
4. Reserve the desired account with `sudo python3 /mnt/storage/vaultwarden/invite.py
   <your-email>`. This uses a temporary loopback-only admin token, sends no email,
   and removes the token after reserving the invitation. The user opens the Vue
   app, chooses 激活账号, and sets their own master password.

Public signups and organization invitations are disabled. `/admin` is blocked at
the proxy and the permanent admin token is unset. No email/password/token belongs
in this repository. The account invitation itself exists only in the private DB.

The container only publishes `127.0.0.1:8222`. HTTPS comes from the existing
OpenResty service. Its own CSP and security headers remain in force. Site request
logging is disabled; application warning/error logs reside on the data disk and
are rotated. No changes to other sites' routes are required.

The systemd unit requires the data-disk mount and checks it explicitly before
starting Compose. Bind mounts disable implicit directory creation to avoid
silently creating a replacement data directory on the root disk.

## Operations

```sh
sudo systemctl status vaultwarden.service
sudo docker inspect personal-vaultwarden --format '{{.State.Health.Status}}'
sudo systemctl list-timers vaultwarden-backup.timer
sudo python3 /mnt/storage/vaultwarden/backup.py
```

Daily backups run at approximately 04:20 Asia/Shanghai and retain the latest 30
archives. The backup uses SQLite's online backup API, checks DB integrity, and
includes attachments, account RSA key, configuration and frontend files. This is
a same-disk recovery copy, not protection against disk loss.

## Offsite Google Drive backup

Because `rain` cannot reach Google APIs directly and must not enable a global
Tailscale exit node (which would alter public server routing), offsite sync uses
a per-process SOCKS5 proxy over Tailscale:

1. On the overseas Tailscale peer (`lisa`, `100.97.118.18`), install `microsocks`
   and enable `microsocks-tailscale.service`, binding strictly to
   `100.97.118.18:1080` (`tailscale0` only, never `0.0.0.0`).
2. On `rain`, install `rclone` and authorize a `drive.file`-scoped OAuth configuration
   at `/mnt/storage/vaultwarden/gdrive/rclone.conf` (`root:root`, `0600`) from a
   workstation with a browser over an SSH local forward:

   ```sh
   ssh -t -L 53682:127.0.0.1:53682 -o HostKeyAlias=110.42.53.232 -p 22222 charles@100.124.114.9 \
     sudo bash /mnt/storage/vaultwarden/gdrive_auth.sh
   ```

3. `gdrive_auth.sh` enables `vaultwarden-gdrive.timer` and runs the initial upload.
   The timer triggers at `05:00` and `13:00` Asia/Shanghai (shortly after
   `vaultwarden-backup.timer` at `04:20` CST and `iam-backup.timer` at `04:20` UTC
   / `12:20` CST).

`gdrive_sync.py` uses `rclone copy` (never `sync`) to upload
`vaultwarden-*.tar.gz` and `iam-*.tar.gz` to `gdrive:Backups/rain/vaultwarden`
and `gdrive:Backups/rain/iam`. It prunes remote archives older than 180 days
while unconditionally retaining at least the 30 newest archives per service.

```sh
sudo systemctl status vaultwarden-gdrive.service --no-pager
sudo systemctl list-timers vaultwarden-gdrive.timer --no-pager
sudo systemctl start vaultwarden-gdrive.service
```

## Restore

Stop `vaultwarden.service`; preserve the current data directory before making
changes. Extract the selected archive into a separate directory on the data disk,
verify `data/db.sqlite3` with SQLite `PRAGMA integrity_check`, and restore its
`data/` together with the saved configuration and frontend. With the container
stopped, make sure no stale `db.sqlite3-wal`/`db.sqlite3-shm` from the replaced DB
is carried across. Retain root-only access to the parent directory. Restart the
service and verify health and user login. Do not run two instances against the
same SQLite directory.

For a frontend rollback, restore the `web/` files from a backup. For upstream
updates, pin a new Vaultwarden version/digest and rerun both crypto and integration
tests before replacing the running version. Back up first.

## TOTP frontend release (2026-10-25)

The authenticator frontend was deployed after 76 unit/Vue tests, disposable
Vaultwarden integration tests and real Chromium desktop/mobile checks. All 144
release files were SHA-256 verified. Existing hashed assets were retained for
open tabs, and `index.html` was replaced atomically after copying new assets.
The backend image, database, SSO settings and account MFA policy were unchanged.

The previous frontend is saved on the server at
`/mnt/storage/vaultwarden/backups/web-before-totp-20261025T135120Z.tar.gz`
(root-only). For a frontend rollback, extract this archive to a separate staging
directory, copy its assets into the existing `web/` bind-mount directory, then
replace `web/index.html` last. Do not replace the bind-mount directory itself or
restore the database for this frontend-only rollback.
