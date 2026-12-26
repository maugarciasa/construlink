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
#      npm audit, lint, typecheck, unit tests, production build, and
#      `npm run test:navigation`, which recreates a throwaway Supabase stack
#      from the migrations and runs the navigation E2E, pgTAP and the
#      integration tests on it (skipped when the PR only changes operations
#      docs or the backup scripts, which the app never loads);
#   2. gitleaks over the PR commit range;
#   3. squash merge pinned to the verified commit (--match-head-commit): a new
#      push to the PR after the gate makes the merge fail.
#
# Database: pgTAP and integration run on the throwaway stack above. A PR that
# touches supabase/ still stops before the merge until the caller passes
# --banco-conferido, stating that the generated types match and the full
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

origem=$(git rev-parse --show-toplevel)
wt="${TMPDIR:-/tmp}/construlink-merge-pr-$pr-$$"

read -r estado topo base rascunho mergeable titulo < <(gh pr view "$pr" \
  --json state,headRefOid,baseRefName,isDraft,mergeable,title \
  --jq '[.state, .headRefOid, .baseRefName, .isDraft, .mergeable, .title] | @tsv')
if [ "$estado" != "OPEN" ] || [ "$base" != "main" ] || [ "$rascunho" != "false" ]; then
  echo "ERRO: a PR #$pr precisa estar aberta, fora de rascunho e contra a main" >&2
  echo "(estado=$estado base=$base rascunho=$rascunho)." >&2
  exit 1
fi
if [ "$mergeable" = "CONFLICTING" ]; then
  echo "ERRO: a PR #$pr tem conflito com a main. Atualize o branch: git fetch origin main && git merge origin/main" >&2
  exit 1
fi

if ! node scripts/versao.mjs validar "$titulo" >/dev/null 2>&1; then
  echo "ERRO: o título da PR #$pr não segue Conventional Commits (validado por scripts/versao.mjs): \"$titulo\"" >&2
  exit 1
fi

git fetch -q origin main "pull/$pr/head"
inicio=$(git merge-base origin/main "$topo")
arquivos=$(git diff --name-only "$inicio" "$topo")

# The gate tests the PR tip, so the tip must already contain main: otherwise the merged result was never tested.
exigir_main_na_pr() {
  git fetch -q origin main
  if ! git merge-base --is-ancestor origin/main "$topo"; then
    echo "ERRO: a main avançou e a PR #$pr não a contém. Atualize o branch: git fetch origin main && git merge origin/main" >&2
    exit 1
  fi
}
exigir_main_na_pr

if grep -q '^supabase/' <<<"$arquivos" && [ "$banco" != true ]; then
  echo "ERRO: a PR #$pr toca supabase/; o gate roda pgTAP e integração, mas não confere tipos nem o E2E completo." >&2
  echo "Com o Supabase local de pé e o código da PR, rode:" >&2
  echo "  node scripts/generate-db-types.mjs && git diff --exit-code -- src/types/database.generated.ts" >&2
  echo "  CONSTRULINK_E2E_CONFIG=valid npm run test:e2e" >&2
  echo "Depois: bash scripts/merge-sem-actions.sh $pr --banco-conferido" >&2
  exit 1
fi

limpar() {
  cd "$origem"
  rm -rf "$wt" 2>/dev/null || true
  git worktree prune 2>/dev/null || true
}
git worktree add -q --detach "$wt" "$topo"
trap limpar EXIT INT TERM
cd "$wt"

echo "== Portão local em ${topo:0:8} (PR #$pr)"
# Always a fresh install: Turbopack rejects a node_modules link that points outside the worktree.
echo "== [1/6] npm ci..."
npm ci --prefer-offline --no-audit --no-fund
echo "== [2/6] npm audit..."
npm audit --omit=dev --audit-level=moderate
echo "== [3/6] Lint..."
npm run lint
echo "== [4/6] Typecheck..."
npm run typecheck
echo "== [5/6] Testes unitários..."
npm run test:unit
echo "== [6/6] Build de produção..."
npm run build

if grep -q -E '^(Dockerfile|\.dockerignore|compose\.yaml|next\.config\.ts|package\.json|package-lock\.json)$' <<<"$arquivos"; then
  echo "== [7/7] Build da imagem Docker..."
  if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
    echo "ERRO: O Docker precisa estar instalado e em execução para validar alterações de container/build." >&2
    exit 1
  fi
  docker compose --env-file .env.example build app
fi

echo "== Gate obrigatório (banco exclusivo: E2E de navegação, desempenho, pgTAP e integração)"
# Nothing in these paths reaches the app, the database or the gate itself, so the E2E and the benchmark would only re-test main.
if grep -qvE '^(docs/operations/|docs/ui-ux/|[^/]+\.md$|scripts/backup-[^/]+$)' <<<"$arquivos"; then
  npm run test:navigation
else
  echo "Dispensado: a PR só muda documentação ou scripts de backup."
fi

echo "== gitleaks em ${inicio:0:8}..${topo:0:8}"
"$gitleaks_bin" git --redact --verbose --log-opts="$inicio..$topo" .

echo "== Merge da PR #$pr"
cd "$origem"
exigir_main_na_pr
# Pins the validated title: the PR title may have been edited during the gate.
gh pr merge "$pr" --squash --match-head-commit "$topo" --subject "$titulo (#$pr)"
echo "Mergeada em squash, presa a ${topo:0:8}."
