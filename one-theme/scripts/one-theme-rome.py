#!/usr/bin/python3 -I
"""Update only the Rome static assets served by nginx on this machine (Linux)."""
import argparse
import ctypes
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from pathlib import Path

ROOT = Path('/opt/one-theme')
REPO = 'qq1109563-cell/sub2api'
ENTRY = ('theme.js', 'theme.css', 'rome.js', 'rome.css')
REQUIRED = {*ENTRY, 'brand/one-line.svg', 'img/trio.webp', 'img/trio_m.webp',
            'img/bg_sky.webp', 'img/bg_night.webp', 'fonts/kuaile-sub.woff2',
            'fonts/outfit-latin-wght-normal.woff2'}
MAX_ASSET = 8 * 1024 * 1024


def download(url, *args, limit=MAX_ASSET):
    # No redirects, proxy credentials, user curl config or URLs supplied by a manifest.
    command = [
        '/usr/bin/curl', '-qfsS', '--proto', '=https', '--noproxy', '*',
        '--connect-timeout', '6', '--max-time', '20', '--max-filesize', str(limit),
        *args, url,
    ]
    github = url.startswith(('https://api.github.com/', 'https://raw.githubusercontent.com/'))
    attempts = 3 if github else 1
    for attempt in range(attempts):
        try:
            # Start a fresh process so a partial response cannot be mixed with the retry.
            return subprocess.check_output(command, timeout=25)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            if attempt + 1 == attempts:
                raise
            time.sleep(2 ** (attempt + 1))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def validate(manifest):
    files = manifest['files']
    if not re.fullmatch('[0-9a-f]{10}', manifest['version']):
        raise ValueError('Invalid version')
    if not REQUIRED.issubset(files) or len(files) > 128:
        raise ValueError('Incomplete or oversized asset set')
    for name, sha in files.items():
        if name not in REQUIRED and not re.fullmatch(r'(img/[a-z0-9_-]+\.webp|fonts/[a-z0-9_-]+\.woff2)', name):
            raise ValueError('Unexpected file: ' + name)
        if not re.fullmatch('[0-9a-f]{64}', sha):
            raise ValueError('Invalid digest: ' + name)
    return files


def verify_assets(directory, manifest):
    version = manifest['version']
    assets = sorted(n for n in manifest['files'] if n.startswith(('img/', 'fonts/')))
    h = hashlib.sha256()
    for name in ['rome.js', 'rome.css', *assets]:
        h.update(name.encode() + b'\0' + (directory / name).read_bytes())
    if h.hexdigest()[:10] != version:
        raise ValueError('Asset set does not match version')
    if f'var V = "{version}";' not in (directory / 'theme.js').read_text(encoding='utf8'):
        raise ValueError('Loader version mismatch')
    refs = re.findall(r'url\("((?:img|fonts)/[^"]+)"\)', (directory / 'theme.css').read_text(encoding='utf8'))
    if not refs or not set(refs).issubset({f'{asset}?v={version}' for asset in assets}):
        raise ValueError('Stylesheet references missing or mismatched assets')


def exchange(a, b):
    # Linux renameat2(RENAME_EXCHANGE) keeps nginx's alias valid throughout the swap.
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renameat2(-100, os.fsencode(a), -100, os.fsencode(b), 2) != 0:
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


def state_dir(root):
    state = root / '.rome-updates'
    state.mkdir(mode=0o700, exist_ok=True)
    if state.is_symlink() or not state.is_dir():
        raise ValueError('Unsafe state directory')
    return state


def palette(live):
    return [(live / name).read_bytes() if (live / name).exists() else None
            for name in ('palette.css', 'palette.css.sig')]


def install(root, manifest, fetch, probe, *, swap=exchange, check=False):
    files = validate(manifest)
    live, state = root / 'public', state_dir(root)
    if live.is_symlink() or not live.is_dir() or any(p.is_symlink() for p in live.rglob('*')):
        raise ValueError('Expected a real public directory without symlinks')
    changes = [name for name, sha in files.items()
               if not (live / name).is_file() or digest((live / name).read_bytes()) != sha]
    if not changes:
        verify_assets(live, manifest)
        print('All assets current')
        return None
    before = palette(live)
    stage = Path(tempfile.mkdtemp(prefix='stage-', dir=state))
    try:
        shutil.copytree(live, stage, dirs_exist_ok=True)
        for name in changes:
            data = fetch(name)
            if not 0 < len(data) <= MAX_ASSET or digest(data) != files[name]:
                raise ValueError('Asset checksum failed: ' + name)
            out = stage / name
            out.parent.mkdir(exist_ok=True)
            out.write_bytes(data)
            out.chmod(0o644)
        for name, sha in files.items():
            if digest((stage / name).read_bytes()) != sha:
                raise ValueError('Staged checksum failed: ' + name)
        verify_assets(stage, manifest)
        if palette(live) != before or palette(stage) != before:
            raise RuntimeError('Concurrent palette refresh, retry later')
        print('Changed assets:', ', '.join(changes))
        if check:
            return None
        backup = state / ('backup-' + stage.name.removeprefix('stage-'))
        if backup.exists():
            raise FileExistsError(backup)
        # The directory at this private path becomes the backup at the instant of exchange.
        stage.rename(backup)
    finally:
        if stage.exists():
            shutil.rmtree(stage)
    pending = state / 'pending'
    pending.write_text(f'{backup.name} {backup.stat().st_ino}')
    swap(live, backup)
    try:
        probe()
    except BaseException:
        swap(live, backup)
        pending.unlink()
        shutil.rmtree(backup)
        print('HTTP verification failed, previous directory restored')
        raise
    pending.unlink()
    os.utime(backup)
    print('Verified. Backup:', backup)
    return backup


def recover(root, swap=exchange):
    state = state_dir(root)
    pending = state / 'pending'
    if pending.exists():
        name, new_inode = pending.read_text().split()
        if not re.fullmatch(r'backup-[a-z0-9_]{8}', name):
            raise ValueError('Invalid recovery record')
        live, backup = root / 'public', state / name
        if live.stat().st_ino == int(new_inode):
            swap(live, backup)
            print('Restored previous directory after interrupted health check')
        if backup.stat().st_ino != int(new_inode):
            raise RuntimeError('Unexpected directory after interrupted update')
        pending.unlink()
        shutil.rmtree(backup)


def probe(site, files):
    def get(path):
        return download(f'https://{site}{path}', '--resolve', f'{site}:443:127.0.0.1')
    html = get('/home')
    if not all(b'/_theme/' + f in html for f in (b'theme.css', b'theme.js', b'palette.css')):
        raise RuntimeError('Theme injection missing')
    for name in (*ENTRY, 'img/trio.webp', 'fonts/kuaile-sub.woff2'):
        if digest(get('/_theme/' + name)) != files[name]:
            raise RuntimeError('Live checksum mismatch: ' + name)


def main():
    import fcntl
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site', required=True, help='nginx HTTPS hostname on this server')
    parser.add_argument('--check', action='store_true', help='download, stage and verify without publishing')
    args = parser.parse_args()
    if not re.fullmatch(r'[a-z0-9][a-z0-9.-]+[a-z0-9]', args.site):
        parser.error('invalid hostname')
    state = state_dir(ROOT)
    with (state / 'lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.check and (state / 'pending').exists():
            raise RuntimeError('Recovery pending. Run the service before checking')
        if not args.check:
            recover(ROOT)
        if 'sub_filter ' not in Path('/etc/nginx/snippets/one-theme-inject.conf').read_text():
            print('Theme injection disabled, skipping')
            return
        sha = download(f'https://api.github.com/repos/{REPO}/commits/main',
                       '-H', 'Accept: application/vnd.github.sha', limit=128).decode().strip()
        if not re.fullmatch('[a-f0-9]{40}', sha):
            raise ValueError('Expected full commit ID')
        base = f'https://raw.githubusercontent.com/{REPO}/{sha}/one-theme/rome/theme'
        manifest = json.loads(download(base + '/manifest.json', limit=32768))
        files = validate(manifest)
        print('Commit', sha, 'version', manifest['version'])
        backup = install(ROOT, manifest, lambda name: download(base + '/public/' + name),
                         lambda: probe(args.site, files), check=args.check)
        if backup:
            previous = [p for p in state.iterdir() if re.fullmatch(r'backup-[a-z0-9_]{8}', p.name)
                        and p.is_dir() and not p.is_symlink() and p != backup]
            for old in sorted(previous, key=lambda p: p.stat().st_mtime_ns, reverse=True)[4:]:
                shutil.rmtree(old)


if __name__ == '__main__':
    main()
