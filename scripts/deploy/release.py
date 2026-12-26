"""Troca a imagem do app na VPS, espera ficar saudavel, roda o smoke e volta atras se algo falhar.

Uso na VPS (/opt/construlink), depois de `docker load` da imagem construlink:<sha7>:
    python3 release.py <sha-de-40-caracteres>
Para voltar a uma versao anterior, o mesmo comando com o sha dela (a imagem construlink:<sha7> precisa estar na VPS).

A imagem antiga e a lida do container em producao; a nova e a tag construlink:<sha7>.
O smoke (smoke.mjs) fica ao lado deste arquivo.
"""
import json, os, pathlib, re, shutil, subprocess, sys, time

root = pathlib.Path('/opt/construlink')
release = sys.argv[1]
assert re.fullmatch(r'[a-f0-9]{40}', release), 'Informe o sha completo (40 caracteres)'
inspect = lambda target: json.loads(subprocess.check_output(['docker', 'inspect', target]))[0]
current = inspect('construlink-app')
old = current['Config']['Image']
image = inspect('construlink:' + release[:7])['Id']
assert old != image, 'Producao ja esta nesta imagem'
compose, env = root / 'compose.yaml', root / '.env'
original_compose, original_env = compose.read_text(), env.read_text()
assert original_compose.count('image: ' + old) == 1, 'compose.yaml nao cita a imagem em producao uma vez so'
# Data e hora no nome: repetir um deploy ou voltar a uma versao ja publicada nao esbarra na copia antiga.
suffix = release[:7] + time.strftime('-%Y%m%d-%H%M%S')
backup_compose = root / ('compose.yaml.before-' + suffix)
backup_env = root / ('.env.before-' + suffix)
shutil.copy2(compose, backup_compose)
shutil.copy2(env, backup_env)
if re.search(r'^APP_RELEASE_SHA=', original_env, re.M):
    new_env = re.sub(r'^APP_RELEASE_SHA=.*$', 'APP_RELEASE_SHA=' + release, original_env, flags=re.M)
else:
    new_env = original_env.rstrip() + '\nAPP_RELEASE_SHA=' + release + '\n'
# O log some junto com o container antigo; guarda antes da troca.
with os.fdopen(os.open(root / 'logs' / ('app-ate-' + suffix + '.log'), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as log:
    subprocess.run(['docker', 'logs', '--timestamps', 'construlink-app'], stdout=log, stderr=subprocess.STDOUT, check=True)
command = ['docker', 'compose', 'up', '-d', '--no-build', '--pull', 'never', 'app']
try:
    compose.write_text(original_compose.replace('image: ' + old, 'image: ' + image))
    env.write_text(new_env)
    subprocess.run(['docker', 'compose', 'config', '--quiet'], cwd=root, check=True)
    subprocess.run(command, cwd=root, check=True)
    for attempt in range(60):
        time.sleep(1)
        deployed = inspect('construlink-app')
        if deployed['Image'] == image and deployed['State'].get('Health', {}).get('Status') == 'healthy':
            break
    else:
        raise RuntimeError('Container nao ficou saudavel')
    assert deployed['Image'] == image
    time.sleep(2)
    with (pathlib.Path(__file__).parent / 'smoke.mjs').open('rb') as smoke:
        subprocess.run(['docker', 'exec', '-i', 'construlink-app', 'node', '--input-type=module'], stdin=smoke, check=True)
    print(json.dumps({'deployed': release, 'image': image, 'rollbackImage': old, 'health': 'healthy'}))
except BaseException:
    shutil.copy2(backup_compose, compose)
    shutil.copy2(backup_env, env)
    subprocess.run(command, cwd=root, check=True)
    print('Deploy falhou; configuracao anterior restaurada.', file=sys.stderr)
    raise
