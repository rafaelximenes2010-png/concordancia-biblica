#!/usr/bin/env bash
# Publica o commit atual (HEAD) no ramo gh-pages, que é o site no ar.
#
# Vários fluxos publicam o site (Publicar app, Traduzir, Notícias, Paisagens) e podem rodar
# ao mesmo tempo. Antes, cada um fazia "git push --force" do seu próprio commit, e quem
# terminava por último apagava o que o outro tinha acabado de publicar (foi o que deixou o
# Especial de Natal sem tradução no ar em 20/12/2026). Agora:
#   - se o site no ar já contém este commit (um fluxo mais novo já publicou), não faz nada;
#   - só publica commits que já estão no main;
#   - troca o gh-pages só se ele ainda estiver como foi lido (--force-with-lease); se outro
#     fluxo publicou no meio, lê de novo e decide outra vez.
set -euo pipefail

buscar() {
  if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
    git fetch -q --depth=200 origin +refs/heads/main:refs/remotes/origin/main +refs/heads/gh-pages:refs/remotes/origin/gh-pages
  else
    git fetch -q origin +refs/heads/main:refs/remotes/origin/main +refs/heads/gh-pages:refs/remotes/origin/gh-pages
  fi
}

aqui=$(git rev-parse HEAD)
for tentativa in 1 2 3 4 5; do
  buscar
  no_ar=$(git rev-parse refs/remotes/origin/gh-pages)
  if git merge-base --is-ancestor "$aqui" "$no_ar"; then
    echo "O site no ar ($no_ar) já contém $aqui. Nada a publicar."
    exit 0
  fi
  if ! git merge-base --is-ancestor "$aqui" refs/remotes/origin/main; then
    echo "::error::$aqui não está no main; não publico um commit que não foi para o main."
    exit 1
  fi
  if git push -q --force-with-lease=refs/heads/gh-pages:"$no_ar" origin "$aqui":refs/heads/gh-pages; then
    echo "Publicado no gh-pages: $aqui (antes: $no_ar)."
    exit 0
  fi
  echo "Outro fluxo publicou ao mesmo tempo; tentando de novo ($tentativa)."
  sleep $((tentativa * 3))
done
echo "::error::Não consegui publicar no gh-pages depois de 5 tentativas."
exit 1
