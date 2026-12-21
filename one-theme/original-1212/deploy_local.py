import ast
import posixpath
from pathlib import Path
import paramiko

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / 'sub2api-one-theme' / 'theme' / 'public'
SSH_SCRIPT = Path(r'C:/Users/Administrator/laotou_ssh.py')
source = ast.parse(SSH_SCRIPT.read_text(encoding='utf-8'))
values = {}
for node in source.body:
    if isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
        try:
            values[node.targets[0].id] = ast.literal_eval(node.value)
        except Exception:
            pass

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(values['HOST'], port=22, username=values['USER'], password=values['password'], timeout=30)
sftp = client.open_sftp()

def mkdir(path):
    try:
        sftp.mkdir(path)
    except IOError:
        pass

tmp = '/tmp/one-theme-1212-deploy'
mkdir(tmp)
mkdir(tmp + '/brand')
for file in sorted(PUBLIC.glob('*')):
    if file.is_file():
        sftp.put(str(file), tmp + '/' + file.name)
for file in sorted((PUBLIC / 'brand').glob('*')):
    if file.is_file():
        sftp.put(str(file), tmp + '/brand/' + file.name)
inject = b'''sub_filter_once on;
sub_filter '</head>' '<link rel="stylesheet" href="/_theme/palette.css"><link rel="stylesheet" href="/_theme/theme.css"><link rel="stylesheet" href="/_theme/refine.css"><script src="/_theme/theme.js"></script></head>';
'''
with sftp.open(tmp + '/one-theme-inject.conf', 'wb') as out:
    out.write(inject)
sftp.close()

cmd = "set -e; install -d -m 755 /opt/one-theme/public/brand; cp -a /tmp/one-theme-1212-deploy/. /opt/one-theme/public/; install -m 644 /tmp/one-theme-1212-deploy/one-theme-inject.conf /etc/nginx/snippets/one-theme-inject.conf; nginx -t; systemctl reload nginx; echo DEPLOY_RELOAD_OK; docker ps --format '{{.Names}} {{.Status}}'"
stdin, stdout, stderr = client.exec_command(cmd, timeout=120)
print(stdout.read().decode('utf-8', 'replace'))
err = stderr.read().decode('utf-8', 'replace')
if err:
    print('--- stderr ---')
    print(err)
client.close()
