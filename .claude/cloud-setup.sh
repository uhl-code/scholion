#!/bin/bash
# Setup script of the Scholion cloud environment (Claude Code in the cloud). Load this file in the
# environment's "Setup script" row (Choose file). It runs as root on Ubuntu 24.04 before Claude Code
# starts, and the result is cached for about two days, so it only provisions the VM: the Node and
# pnpm versions the repository pins (the image has Node 22 and 24) and Playwright's browsers with
# their system libraries. Dependencies are installed per session by .claude/hooks/cloud-session-start.mjs.
#
# The versions come from the checkout (the script starts in the folder that holds it), so that a
# Renovate update of .node-version, package.json ("packageManager") or the catalog in
# pnpm-workspace.yaml needs no new copy of this script in the environment; the values below are the
# fallback when the checkout is missing.
#
# Network: "Limited" with "Allow package managers" covers nodejs.org, the npm registry and Ubuntu's
# archives; the browsers need cdn.playwright.dev and playwright.download.prss.microsoft.com as
# allowed domains (CLAUDE.md, "Cloud sessions").
set -euo pipefail

NODE_VERSION=26.14.0
PNPM_VERSION=12.26.0
PLAYWRIGHT_VERSION=1.65.2
repo=scholion
if [ -f "${repo}/.node-version" ]; then
  NODE_VERSION=$(tr -d '[:space:]' <"${repo}/.node-version")
fi
if [ -f "${repo}/package.json" ]; then
  found=$(sed -n 's/.*"packageManager": *"pnpm@\([0-9][0-9.]*\)".*/\1/p' "${repo}/package.json")
  PNPM_VERSION=${found:-${PNPM_VERSION}}
fi
if [ -f "${repo}/pnpm-workspace.yaml" ]; then
  found=$(sed -n 's/^  playwright: *\([0-9][0-9.]*\) *$/\1/p' "${repo}/pnpm-workspace.yaml")
  PLAYWRIGHT_VERSION=${found:-${PLAYWRIGHT_VERSION}}
fi
echo "Node ${NODE_VERSION}, pnpm ${PNPM_VERSION}, Playwright ${PLAYWRIGHT_VERSION}"

node_dir=/opt/node26
archive="node-v${NODE_VERSION}-linux-x64.tar.xz"
work=$(mktemp -d)
curl -fsSL -o "${work}/${archive}" "https://nodejs.org/dist/v${NODE_VERSION}/${archive}"
curl -fsSL -o "${work}/SHASUMS256.txt" "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt"
(cd "${work}" && grep " ${archive}\$" SHASUMS256.txt | sha256sum -c -)
rm -rf "${node_dir}"
mkdir -p "${node_dir}"
tar -xJf "${work}/${archive}" -C "${node_dir}" --strip-components=1
rm -rf "${work}"
# npm 11 blocks install scripts by default, and pnpm 12 creates its binary in its postinstall.
"${node_dir}/bin/npm" install --global --allow-scripts=pnpm "pnpm@${PNPM_VERSION}"
test -x "${node_dir}/bin/pnpm" || { echo "pnpm was not installed in ${node_dir}/bin" >&2; exit 1; }

# Node 26 for every shell, hook and tool, whatever comes first on PATH: link it into /usr/local/bin
# and over the image's own copies.
for name in node npm npx pnpm pnpx; do
  ln -sf "${node_dir}/bin/${name}" "/usr/local/bin/${name}"
  IFS=: read -ra dirs <<<"${PATH}"
  for dir in "${dirs[@]}"; do
    if [ "${dir}" != "${node_dir}/bin" ] && [ -e "${dir}/${name}" ]; then
      ln -sf "${node_dir}/bin/${name}" "${dir}/${name}"
    fi
  done
done
node --version
pnpm --version

# Browsers for Vitest's browser mode and e2e: Chromium, Firefox and WebKit, which runs on Ubuntu.
# Without the two Playwright hosts allowed this fails; the session then starts without browsers.
if ! npx --yes "playwright@${PLAYWRIGHT_VERSION}" install --with-deps chromium firefox webkit; then
  echo "Playwright's browsers were not installed: allow cdn.playwright.dev and playwright.download.prss.microsoft.com." >&2
fi
