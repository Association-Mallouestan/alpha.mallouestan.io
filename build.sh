#!/usr/bin/env bash
mkdir -p _site
docker run --rm --user "$(id -u):$(id -g)" \
  -e SITE_URL=https://example.com \
  -v "$PWD/content:/app/content:Z" \
  -v "$PWD/config:/app/config:Z" \
  -v "$PWD/theme:/app/theme":Z \
  -v "$PWD/_site:/app/_site":Z \
  benchpress