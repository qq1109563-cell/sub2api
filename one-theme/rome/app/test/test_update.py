"""Offline checks. Never touch an installed service or use the network."""
import copy
import importlib.util
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

THEME = Path(__file__).resolve().parents[2] / 'theme'
spec = importlib.util.spec_from_file_location('rome_update', THEME.parents[1] / 'scripts/one-theme-rome.py')
update = importlib.util.module_from_spec(spec)
spec.loader.exec_module(update)


def exchange(a, b):
    if os.name == 'posix':
        return update.exchange(a, b)
    # Windows has no renameat2. All three paths are inside the test's temporary directory.
    tmp = a.parent / 'test-swap'
    a.rename(tmp)
    b.rename(a)
    tmp.rename(b)


class UpdateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.live = self.root / 'public'
        shutil.copytree(THEME / 'public', self.live)
        (self.live / 'theme.js').write_bytes(b'old')
        (self.live / 'palette.css').write_bytes(b'local')
        (self.live / 'brand/site.svg').write_bytes(b'custom')
        self.manifest = json.loads((THEME / 'manifest.json').read_bytes())
        self.fetch = lambda name: (THEME / 'public' / name).read_bytes()
        self.probe = lambda: None

    def deploy(self):
        return update.install(self.root, self.manifest, self.fetch, self.probe, swap=exchange)

    def test_install_preserves_site_files_and_noop(self):
        backup = self.deploy()
        self.assertEqual((backup / 'theme.js').read_bytes(), b'old')
        self.assertEqual((self.live / 'theme.js').read_bytes(), self.fetch('theme.js'))
        self.assertEqual((self.live / 'palette.css').read_bytes(), b'local')
        self.assertEqual((self.live / 'brand/site.svg').read_bytes(), b'custom')
        self.fetch = lambda _: self.fail('unchanged release should not download assets')
        self.assertIsNone(self.deploy())

    def test_corrupt_response_cannot_replace_files(self):
        self.fetch = lambda _: b'bad bytes'
        with self.assertRaises(ValueError):
            self.deploy()
        self.assertEqual((self.live / 'theme.js').read_bytes(), b'old')

    def test_http_failure_restores_all_files(self):
        def fail():
            self.assertEqual((self.live / 'theme.js').read_bytes(), self.fetch('theme.js'))
            raise OSError('HTTP 503')
        self.probe = fail
        with self.assertRaisesRegex(OSError, '503'):
            self.deploy()
        self.assertEqual((self.live / 'theme.js').read_bytes(), b'old')
        self.assertEqual((self.live / 'palette.css').read_bytes(), b'local')

    def test_paths_missing_assets_and_bad_version_rejected(self):
        original = copy.deepcopy(self.manifest)
        for key in ('../server.py', 'img/../../escape.webp', 'theme.js', 'img/trio.webp', 'version', 'palette.css'):
            self.manifest = copy.deepcopy(original)
            files = self.manifest['files']
            if key == 'version':
                self.manifest['version'] = '0000000000'
            elif key in files:
                del files[key]
            else:
                files[key] = files['theme.js']
            with self.subTest(key=key), self.assertRaises(ValueError):
                self.deploy()
            self.assertEqual((self.live / 'theme.js').read_bytes(), b'old')

    def test_palette_update_during_download_aborts(self):
        def fetch(name):
            (self.live / 'palette.css').write_bytes(b'new local palette')
            return (THEME / 'public' / name).read_bytes()
        self.fetch = fetch
        with self.assertRaisesRegex(RuntimeError, 'palette'):
            self.deploy()
        self.assertEqual((self.live / 'palette.css').read_bytes(), b'new local palette')
        self.assertEqual((self.live / 'theme.js').read_bytes(), b'old')

    def test_github_download_recovers_without_appending_failed_bytes(self):
        import subprocess
        failure = subprocess.CalledProcessError(22, 'curl', output=b'partial bytes')
        with patch.object(subprocess, 'check_output', side_effect=[failure, b'complete']) as call, patch('time.sleep'):
            self.assertEqual(update.download('https://raw.githubusercontent.com/test'), b'complete')
            self.assertEqual(call.call_count, 2)

    def test_github_retries_are_bounded_and_local_probe_fails_fast(self):
        import subprocess
        failure = subprocess.CalledProcessError(22, 'curl')
        for url, expected in [('https://api.github.com/test', 3), ('https://site.example/home', 1)]:
            with patch.object(subprocess, 'check_output', side_effect=failure) as call, patch('time.sleep'):
                with self.assertRaises(subprocess.CalledProcessError):
                    update.download(url)
                self.assertEqual(call.call_count, expected)

    def test_check_only_never_publishes(self):
        update.install(self.root, self.manifest, self.fetch, lambda: self.fail('unexpected probe'),
                       check=True, swap=exchange)
        self.assertEqual((self.live / 'theme.js').read_bytes(), b'old')

    def test_interrupted_check_recovers_next_run(self):
        def interrupt(a, b):
            exchange(a, b)
            raise InterruptedError()
        with self.assertRaises(InterruptedError):
            update.install(self.root, self.manifest, self.fetch, self.probe, swap=interrupt)
        self.assertEqual((self.live / 'theme.js').read_bytes(), self.fetch('theme.js'))
        update.recover(self.root, swap=exchange)
        self.assertEqual((self.live / 'theme.js').read_bytes(), b'old')
        self.assertFalse((self.root / '.rome-updates/pending').exists())

    @unittest.skipUnless(os.name == 'posix', 'Linux symlink guard')
    def test_symlink_is_not_followed(self):
        (self.live / 'img/link.webp').symlink_to(self.root / 'outside')
        with self.assertRaises(ValueError):
            self.deploy()


if __name__ == '__main__':
    unittest.main()
