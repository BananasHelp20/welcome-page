#!/usr/bin/env bash
# Updates only the CT 100 static hub from the latest committed repository revision.
# It stages and validates the public files before swapping directories and keeps a rollback copy.
set -Eeuo pipefail
umask 077

SOURCE_REPOSITORY="${MAIN_SOURCE_REPOSITORY:-https://github.com/BananasHelp20/welcome-page.git}"
SOURCE_BRANCH="${MAIN_SOURCE_BRANCH:-main}"
LIVE_DIR=/var/www/willi-server
LOCK_FILE=/run/lock/willi-server-main-update.lock
TEMP_DIR=""
STAGE_DIR=""
PREVIOUS_DIR=""
ACTIVATED=false

# Removes only this invocation's private clone after all checks or rollback finish.
cleanup() {
  if [[ -n "${TEMP_DIR}" && -d "${TEMP_DIR}" ]]; then
    rm -rf -- "${TEMP_DIR}"
  fi
}

# Restores the old static directory if a post-swap validation fails.
rollback() {
  local failure_status=$?
  trap - ERR
  if [[ "${ACTIVATED}" == true && -d "${PREVIOUS_DIR}" ]]; then
    local failed_dir="${PREVIOUS_DIR/previous-/failed-}"
    if [[ -e "${failed_dir}" ]]; then
      printf 'Rollback destination already exists: %s\n' "${failed_dir}" >&2
    else
      mv -- "${LIVE_DIR}" "${failed_dir}" && mv -- "${PREVIOUS_DIR}" "${LIVE_DIR}" ||
        printf 'Automatic restoration failed; inspect %s and %s.\n' "${LIVE_DIR}" "${PREVIOUS_DIR}" >&2
    fi
  fi
  printf 'Main website update failed (exit %s).\n' "${failure_status}" >&2
  exit "${failure_status}"
}

trap cleanup EXIT
trap rollback ERR

# Requires the fixed production paths and a working local Nginx origin.
preflight() {
  [[ "${EUID}" -eq 0 ]] || { printf 'Run with sudo on CT 100.\n' >&2; exit 1; }
  [[ -d "${LIVE_DIR}" && ! -L "${LIVE_DIR}" ]] || { printf 'The static site is missing.\n' >&2; exit 1; }
  for command_name in git nginx curl flock; do
    command -v "${command_name}" >/dev/null || {
      printf 'Missing required command: %s\n' "${command_name}" >&2
      return 1
    }
  done
  nginx -t
  curl --fail --silent --show-error http://127.0.0.1:8080/ >/dev/null
}

# Clones the pushed public branch into a private temporary directory.
clone_source() {
  TEMP_DIR="$(mktemp -d /tmp/willi-server-main-update.XXXXXX)"
  env GIT_TERMINAL_PROMPT=0 \
    git clone --depth 1 --single-branch --branch "${SOURCE_BRANCH}" \
    "${SOURCE_REPOSITORY}" "${TEMP_DIR}/repo"
  git -C "${TEMP_DIR}/repo" rev-parse --verify HEAD
}

# Copies only the six production inputs and rejects links or incomplete static releases.
stage_site() {
  local source_dir="${TEMP_DIR}/repo"
  [[ -d "${source_dir}/assets" ]] || { printf 'Main source directory is missing.\n' >&2; return 1; }
  [[ -z "$(find "${source_dir}" -type l -print -quit)" ]] || {
    printf 'The pushed static source contains a symbolic link.\n' >&2; return 1;
  }
  STAGE_DIR="/var/www/.willi-server-next-${1}"
  PREVIOUS_DIR="/var/www/willi-server-previous-${1}"
  [[ ! -e "${STAGE_DIR}" && ! -e "${PREVIOUS_DIR}" ]] || {
    printf 'A staging or rollback path already exists.\n' >&2; return 1;
  }
  install -d -o root -g root -m 0755 "${STAGE_DIR}"
  for name in index.html legal.html styles.css script.js; do
    install -o root -g root -m 0644 "${source_dir}/${name}" "${STAGE_DIR}/${name}"
  done
  cp -a -- "${source_dir}/assets" "${STAGE_DIR}/assets"
  chown -R root:root "${STAGE_DIR}/assets"
  find "${STAGE_DIR}/assets" -type d -exec chmod 0755 {} +
  find "${STAGE_DIR}/assets" -type f -exec chmod 0644 {} +
  [[ -z "$(find "${STAGE_DIR}" -type l -print -quit)" ]] || {
    printf 'A static asset is a symbolic link.\n' >&2; return 1;
  }
  for name in index.html legal.html styles.css script.js assets/favicon.ico assets/hero-placeholder.svg; do
    [[ -s "${STAGE_DIR}/${name}" ]] || { printf 'Missing static file: %s\n' "${name}" >&2; return 1; }
  done
  grep -Fq 'href="legal.html"' "${STAGE_DIR}/index.html"
  grep -Fq 'https://plants.willi-server.com' "${STAGE_DIR}/index.html"
  grep -Fq 'https://archive.willi-server.com' "${STAGE_DIR}/index.html"
  if command -v node >/dev/null; then node --check "${STAGE_DIR}/script.js"; fi
}

# Publishes the staged site and verifies Nginx serves every critical local resource.
publish_site() {
  mv -- "${LIVE_DIR}" "${PREVIOUS_DIR}"
  mv -- "${STAGE_DIR}" "${LIVE_DIR}" || {
    mv -- "${PREVIOUS_DIR}" "${LIVE_DIR}"
    return 1
  }
  ACTIVATED=true
  nginx -t
  for resource in / /legal.html /styles.css /script.js /assets/hero-placeholder.svg /assets/favicon.ico; do
    curl --fail --silent --show-error "http://127.0.0.1:8080${resource}" >/dev/null
  done
}

# Serializes a one-command update while leaving rollback files for operator review.
main() {
  [[ "$#" -eq 0 ]] || { printf 'Usage: sudo updateMain.sh\n' >&2; exit 2; }
  preflight
  exec 9>"${LOCK_FILE}"
  flock -n 9 || { printf 'Another main-site update is running.\n' >&2; exit 1; }
  local stamp
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  clone_source
  stage_site "${stamp}"
  publish_site
  printf 'Main website updated to %s. Previous release: %s\n' \
    "$(git -C "${TEMP_DIR}/repo" rev-parse --short HEAD)" "${PREVIOUS_DIR}"
}

if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then main "$@"; fi
