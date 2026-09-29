#!/usr/bin/env bash
#
# merge-sem-actions.sh — merges a PR without GitHub Actions.
#
# Usage:
#   bash scripts/merge-sem-actions.sh <pr-number>
#   bash scripts/merge-sem-actions.sh <pr-number> --banco-conferido
#
# The repository has no CI gate (Actions is off: .github/workflows/ci.yml runs
# only by manual dispatch). This script is the gate, same model as the Nallon
# project:
#   1. local gate on the exact PR commit, in an isolated worktree (another
#      session changing HEAD in a checkout does not affect the run):
#      npm audit, lint, typecheck, unit tests and production build;
#   2. gitleaks over the PR commit range;
#   3. squash merge pinned to the verified commit (--match-head-commit): a new
#      push to the PR after the gate makes the merge fail.
#
# Database: the local Supabase stack is shared by every checkout on this
# machine, so this script does not reset or test it. A PR that touches
# supabase/ stops before the merge until the caller passes --banco-conferido,
# stating that `npm run test:db`, `npm run test:integration` and the
# authenticated E2E suite passed with the PR code and the local stack running.
set -euo pipefail

pr="${1:?Uso: bash scripts/merge-sem-actions.sh <numero-da-pr> [--banco-conferido]}"
banco=false
shift
while [ $# -gt 0 ]; do
  case "$1" in
    --banco-conferido) banco=true ;;
    *) echo "Argumento desconhecido: $1" >&2; exit 1 ;;
  esac
  shift
done

command -v gh >/dev/null 2>&1 || { echo "ERRO: gh não encontrado; sem ele não há merge." >&2; exit 1; }

gitleaks_bin=$(command -v gitleaks 2>/dev/null || ls "$HOME"/.cache/gitleaks-*/gitleaks* 2>/dev/null | grep -E 'gitleaks(\.exe)?$' | sort -V | tail -1 || true)
if [ -z "$gitleaks_bin" ]; then
  echo "ERRO: gitleaks não encontrado no PATH nem em ~/.cache/gitleaks-*." >&2
  echo "Instale com: scoop install gitleaks" >&2
  exit 1
fi

case "$(node -v 2>/dev/null)" in
  v24.*) ;;
  *) echo "AVISO: node $(node -v 2>/dev/null) fora do engine do projeto (>=24 <25)." >&2 ;;
esac

# node_modules comes from the checkout that calls the script.
origem=$(git rev-parse --show-toplevel)
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
wt="${TMPDIR:-/tmp}/construlink-merge-pr-$pr-$$"
windows=false
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) windows=true ;; esac

read -r estado topo base rascunho mergeable < <(gh pr view "$pr" \
  --json state,headRefOid,baseRefName,isDraft,mergeable \
  --jq '[.state, .headRefOid, .baseRefName, .isDraft, .mergeable] | @tsv')
if [ "$estado" != "OPEN" ] || [ "$base" != "main" ] || [ "$rascunho" != "false" ]; then
  echo "ERRO: a PR #$pr precisa estar aberta, fora de rascunho e contra a main" >&2
  echo "(estado=$estado base=$base rascunho=$rascunho)." >&2
  exit 1
fi
if [ "$mergeable" = "CONFLICTING" ]; then
  echo "ERRO: a PR #$pr tem conflito com a main. Atualize o branch: git fetch origin main && git merge origin/main" >&2
  exit 1
fi

git fetch -q origin main "pull/$pr/head"
inicio=$(git merge-base origin/main "$topo")
arquivos=$(git diff --name-only --diff-filter=d "$inicio" "$topo")

if grep -q '^supabase/' <<<"$arquivos" && [ "$banco" != true ]; then
  echo "ERRO: a PR #$pr toca supabase/ e este script não testa o banco." >&2
  echo "Com o Supabase local de pé e o código da PR, rode:" >&2
  echo "  npm run test:db && npm run test:integration && CONSTRULINK_E2E_CONFIG=valid npm run test:e2e" >&2
  echo "Depois: bash scripts/merge-sem-actions.sh $pr --banco-conferido" >&2
  exit 1
fi

limpar() {
  cd "$origem"
  # Remove the node_modules junction first so rm never follows it.
  [ -e "$wt/node_modules" ] && rm -f "$wt/node_modules" 2>/dev/null || true
  rm -rf "$wt" 2>/dev/null || true
  git worktree prune 2>/dev/null || true
}
git worktree add -q --detach "$wt" "$topo"
trap limpar EXIT INT TERM
cd "$wt"

echo "== Portão local em ${topo:0:8} (PR #$pr)"
if grep -qE '^(package\.json|package-lock\.json)$' <<<"$arquivos"; then
  echo "== [1/6] Dependências alteradas na PR: npm ci..."
  npm ci --no-audit --no-fund
elif [ "$windows" = true ]; then
  echo "== [1/6] Reutilizando node_modules (junction)..."
  MSYS_NO_PATHCONV=1 cmd.exe /c mklink /J "$(cygpath -w "$wt/node_modules")" "$(cygpath -w "$origem/node_modules")" >/dev/null
else
  echo "== [1/6] Reutilizando node_modules (symlink)..."
  ln -s "$origem/node_modules" "$wt/node_modules"
fi
echo "== [2/6] npm audit..."
npm audit --audit-level=moderate
echo "== [3/6] Lint..."
npm run lint
echo "== [4/6] Typecheck..."
npm run typecheck
echo "== [5/6] Testes unitários..."
npm run test:unit
echo "== [6/6] Build de produção..."
npm run build

echo "== gitleaks em ${inicio:0:8}..${topo:0:8}"
"$gitleaks_bin" git --redact --verbose --log-opts="$inicio..$topo" .

echo "== Merge da PR #$pr"
cd "$origem"
gh pr merge "$pr" --squash --match-head-commit "$topo"
echo "Mergeada em squash, presa a ${topo:0:8}."
