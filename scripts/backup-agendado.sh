#!/usr/bin/env bash
# Backup diário da produção na máquina do dono (Linux/WSL com systemd).
#   bash scripts/backup-agendado.sh instalar   copia o necessário e liga o agendamento (repetir quando os scripts mudarem)
#   bash scripts/backup-agendado.sh rodar      faz o backup do dia; é o que o agendamento chama
#   bash scripts/backup-agendado.sh avisar     mostra o aviso de falha no Windows
# Roda de uma cópia própria, e não do clone: o clone troca de branch e fica sem node_modules.
set -euo pipefail
umask 077

app="$HOME/.local/share/construlink-backup"
frase="$HOME/.config/construlink-backup/frase-senha"
destino="$HOME/backups/construlink"
unidades="$HOME/.config/systemd/user"
manter=30

instalar() {
  local origem versao
  origem=$(cd "$(dirname "$0")/.." && pwd)
  versao=$(node -p "require('$origem/package.json').devDependencies.supabase")
  mkdir -p "$app/scripts" "$(dirname "$frase")" "$destino" "$unidades"
  cp "$origem"/scripts/backup-{agendado.sh,producao.mjs,crypto.mjs,storage.mjs} "$app/scripts/"
  npm install --prefix "$app" --no-audit --no-fund --silent "supabase@$versao"
  [ -s "$frase" ] || openssl rand -base64 30 > "$frase"

  cat > "$unidades/construlink-backup.service" <<UNIT
[Unit]
Description=Backup diário do Construlink (banco e arquivos)
OnFailure=construlink-backup-falhou.service

[Service]
Type=oneshot
Environment=PATH=$(dirname "$(command -v node)"):/usr/local/bin:/usr/bin:/bin
ExecStart=/bin/bash $app/scripts/backup-agendado.sh rodar
TimeoutStartSec=30min
UNIT
  cat > "$unidades/construlink-backup-falhou.service" <<UNIT
[Unit]
Description=Aviso de falha no backup do Construlink

[Service]
Type=oneshot
ExecStart=/bin/bash $app/scripts/backup-agendado.sh avisar
UNIT
  # Persistent: se a máquina estava desligada na hora, roda ao ligar.
  cat > "$unidades/construlink-backup.timer" <<UNIT
[Unit]
Description=Agenda do backup diário do Construlink

[Timer]
OnCalendar=*-*-* 12:30
Persistent=true
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable --now construlink-backup.timer
  echo "Agendado. Guarde a frase-senha fora desta máquina: $frase"
}

rodar() {
  local pasta
  # O dump roda em contêiner, e ao ligar a máquina o Docker Desktop sobe depois do agendamento.
  timeout 900 bash -c 'until docker info >/dev/null 2>&1; do sleep 5; done' || { echo "Docker não ficou pronto em 15 minutos; backup não feito." >&2; exit 1; }
  # Um backup morto no meio (desligamento, falta de luz) não chega à própria limpeza e deixa a cópia sem cifra no disco.
  find "$destino" -mindepth 2 -maxdepth 2 -type d -name claro -exec rm -rf -- {} +
  pasta="$destino/$(date +%F-%H%M%S)"
  BACKUP_ROOT="$pasta" BACKUP_PASSPHRASE="$(cat "$frase")" node "$app/scripts/backup-producao.mjs"
  # Só as pastas criadas aqui (data e hora no nome); o que for guardado à mão com outro nome fica.
  find "$destino" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended \
    -regex '.*/[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}' | sort | head -n "-$manter" | xargs -r -d '\n' rm -rf --
}

avisar() {
  /mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -Command '
    Add-Type -AssemblyName System.Windows.Forms
    $n = New-Object System.Windows.Forms.NotifyIcon
    $n.Icon = [System.Drawing.SystemIcons]::Warning
    $n.Visible = $true
    $n.ShowBalloonTip(20000, "Backup do Construlink falhou", "Detalhes: journalctl --user -u construlink-backup", "Error")
    Start-Sleep 20
    $n.Dispose()'
}

case "${1:-}" in
  instalar | rodar | avisar) "$1" ;;
  *) echo "Uso: bash scripts/backup-agendado.sh instalar|rodar|avisar" >&2; exit 2 ;;
esac
