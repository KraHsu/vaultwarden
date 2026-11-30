#!/usr/bin/env python3
"""Sync local Vaultwarden and IAM backups to Google Drive via Tailscale proxy.

Uses `rclone copy` (never `sync`) so routine 30-day local pruning on `rain`
does not delete historical archives in Google Drive. Retains 180 days remotely
while always keeping at least the newest 30 archives per service.
"""
import datetime
import json
import os
from pathlib import Path
import subprocess
import time

if not os.path.ismount('/mnt/storage'):
    raise SystemExit('Data disk is not mounted; refusing offsite sync')

config = Path(os.environ.get('RCLONE_CONFIG', '/mnt/storage/vaultwarden/gdrive/rclone.conf'))
if not config.is_file():
    raise SystemExit(f'Missing rclone config at {config}; authorize Google Drive first')

remote_root = os.environ.get('GDRIVE_REMOTE', 'gdrive:Backups/rain').rstrip('/')
proxy = os.environ.get('GDRIVE_PROXY', 'socks5://100.97.118.18:1080').strip()
retention_days = int(os.environ.get('GDRIVE_RETENTION_DAYS', '180'))
min_keep = int(os.environ.get('GDRIVE_MIN_KEEP', '30'))

env = os.environ.copy()
env['RCLONE_CONFIG'] = str(config)
if proxy:
    env['HTTP_PROXY'] = proxy
    env['HTTPS_PROXY'] = proxy
    env['ALL_PROXY'] = proxy


def rclone(*args: str, capture: bool = False) -> str:
    cmd = [
        'rclone', *args,
        '--tpslimit', '1',
        '--tpslimit-burst', '1',
        '--contimeout', '30s',
        '--timeout', '300s',
        '--retries', '6',
        '--retries-sleep', '15s',
        '--low-level-retries', '10',
    ]
    for attempt in range(3):
        result = subprocess.run(
            cmd,
            env=env,
            text=True,
            stdout=subprocess.PIPE if capture else None,
        )
        if result.returncode == 0:
            return result.stdout if capture else ''
        if attempt == 2:
            raise subprocess.CalledProcessError(result.returncode, cmd)
        time.sleep(65)
    return ''


def parse_iso(value: str) -> datetime.datetime:
    if value.endswith('Z'):
        value = value[:-1] + '+00:00'
    dt = datetime.datetime.fromisoformat(value)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


targets = [
    ('vaultwarden', Path('/mnt/storage/vaultwarden/backups'), 'vaultwarden-*.tar.gz'),
    ('iam', Path('/mnt/storage/iam/backups'), 'iam-*.tar.gz'),
]

now = datetime.datetime.now(datetime.timezone.utc)
cutoff = now - datetime.timedelta(days=retention_days)

for name, local_dir, pattern in targets:
    if not local_dir.is_dir():
        print(f'Skipping {name}: {local_dir} not present')
        continue
    remote_dir = f'{remote_root}/{name}'
    rclone(
        'copy', str(local_dir), remote_dir,
        '--include', pattern,
        '--transfers', '1',
        '--checkers', '1',
    )
    listing = json.loads(rclone('lsjson', remote_dir, '--files-only', '--include', pattern, capture=True))
    listing.sort(key=lambda item: (item.get('ModTime', ''), item.get('Name', '')), reverse=True)
    pruned = 0
    for item in listing[min_keep:]:
        mod_time = parse_iso(item['ModTime'])
        if mod_time < cutoff:
            rclone('deletefile', f"{remote_dir}/{item['Name']}")
            pruned += 1
    kept = len(listing) - pruned
    total_mib = sum(item.get('Size', 0) for item in listing[:kept]) / (1024 * 1024)
    print(f'Synced {name} -> {remote_dir}: {kept} archives ({total_mib:.1f} MiB), pruned {pruned}')
