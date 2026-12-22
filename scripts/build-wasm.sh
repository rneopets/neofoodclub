#!/bin/sh
# Some build platforms (e.g. Cloudflare Pages) run `npm run build` in a
# container with no Rust toolchain, so wasm-pack (needed below) isn't on
# PATH: "sh: 1: wasm-pack: not found". Bootstrap it on demand; local dev and
# CI already have wasm-pack installed and skip straight to the build.
set -e

WASM_SHA=$(git -C wasm/neofoodclub_rs rev-parse HEAD)
PKG_DIR=wasm/pkg
CACHE_BASE="https://pub-fe0294c3912c4425b7e998411ef6e975.r2.dev/wasm-pkg-$WASM_SHA.tar.gz"

# Portable sha256: sha256sum on Linux, shasum on macOS.
sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print $1}'
  else
    shasum -a 256 "$1" | awk '{print $1}'
  fi
}

if [ -f "$PKG_DIR/.build-sha" ] && [ "$(cat "$PKG_DIR/.build-sha")" = "$WASM_SHA" ] && [ -f "$PKG_DIR/neofoodclub_wasm_bg.wasm" ]; then
  echo "wasm/pkg already built for $WASM_SHA, skipping"
  exit 0
fi

rm -rf "$PKG_DIR" && mkdir -p "$PKG_DIR"

# The cache is a public bucket: a poisoned or corrupted tarball would run as
# arbitrary code in every visitor's browser, so a cached build is only
# accepted when its published checksum matches. Entries published before
# checksums existed have no .sha256 sidecar and are refused; the next build
# repopulates the cache with checksummed artifacts.
cache_hit=0
if curl -fsSL -o /tmp/wasm-pkg-cache.tar.gz "$CACHE_BASE"; then
  if curl -fsSL -o /tmp/wasm-pkg-cache.tar.gz.sha256 "$CACHE_BASE.sha256"; then
    expected=$(awk '{print $1}' /tmp/wasm-pkg-cache.tar.gz.sha256)
    actual=$(sha256_of /tmp/wasm-pkg-cache.tar.gz)
    if [ "$expected" = "$actual" ]; then
      cache_hit=1
    else
      echo "warning: checksum mismatch for cached wasm build $WASM_SHA - ignoring cache" >&2
    fi
  else
    echo "warning: no published checksum for cached wasm build $WASM_SHA - ignoring cache (refusing unverified artifact)" >&2
  fi
fi

if [ "$cache_hit" = "1" ]; then
  tar -xzf /tmp/wasm-pkg-cache.tar.gz -C "$PKG_DIR" --exclude='._*' --exclude='.DS_Store'
  echo "$WASM_SHA" > "$PKG_DIR/.build-sha"
  echo "Restored prebuilt wasm/pkg for $WASM_SHA from cache (checksum verified)"
  exit 0
fi
echo "No verified cached wasm build found for $WASM_SHA, compiling from source"

if ! command -v wasm-pack >/dev/null 2>&1; then
  export RUSTUP_HOME="${RUSTUP_HOME:-/tmp/rustup}"
  export CARGO_HOME="${CARGO_HOME:-/tmp/cargo}"
  export PATH="$CARGO_HOME/bin:$PATH"

  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs -o /tmp/rustup-init.sh
  sh /tmp/rustup-init.sh -y --profile minimal --default-toolchain stable --target wasm32-unknown-unknown
  . "$CARGO_HOME/env"

  curl https://rustwasm.github.io/wasm-pack/installer/init.sh -sSf -o /tmp/wasm-pack-init.sh
  sh /tmp/wasm-pack-init.sh
fi

wasm-pack build wasm/neofoodclub_rs/crates/wasm --target bundler --out-dir ../../../pkg --out-name neofoodclub_wasm
echo "$WASM_SHA" > "$PKG_DIR/.build-sha"

if [ -n "$WASM_CACHE_UPLOAD_TOKEN" ]; then
  COPYFILE_DISABLE=1 tar -czf /tmp/wasm-pkg-cache.tar.gz -C "$PKG_DIR" --exclude='._*' --exclude='.DS_Store' .
  # Publish the tarball and its checksum together; downloaders verify the
  # pair and refuse anything without a matching checksum.
  sha256_of /tmp/wasm-pkg-cache.tar.gz > /tmp/wasm-pkg-cache.tar.gz.sha256
  CLOUDFLARE_API_TOKEN="$WASM_CACHE_UPLOAD_TOKEN" npx wrangler r2 object put "neofoodclub-wasm-cache/wasm-pkg-$WASM_SHA.tar.gz" --file /tmp/wasm-pkg-cache.tar.gz --remote || echo "warning: failed to publish wasm cache to R2 (non-fatal)"
  CLOUDFLARE_API_TOKEN="$WASM_CACHE_UPLOAD_TOKEN" npx wrangler r2 object put "neofoodclub-wasm-cache/wasm-pkg-$WASM_SHA.tar.gz.sha256" --file /tmp/wasm-pkg-cache.tar.gz.sha256 --remote || echo "warning: failed to publish wasm cache checksum to R2 (non-fatal)"
fi