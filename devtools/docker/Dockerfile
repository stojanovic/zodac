FROM node:24-bookworm-slim

# Zodac dev container. Same Debian/glibc layout as the Graphybara container,
# on Node 24, cut down to what Zodac needs: Node for the frontend, the lint
# plugin and the DRT harness, and Lean 4 for eval, the elaborator and the
# proofs. No AWS tooling, browser, Rust, Python or Ollama.
RUN apt-get update && apt-get upgrade -y && \
  apt-get install -y --no-install-recommends \
    git bash curl vim make rsync unzip \
    libc-dev g++ binutils pkg-config file patch jq \
    ripgrep \
    bat \
    zstd \
    openssh-client \
    ca-certificates tzdata \
  && rm -rf /var/lib/apt/lists/*

# Node 22 next to the base image's Node 24: DRT runs against both. Only the
# binary is copied, under the name `node22`; `node`, npm and pnpm stay on 24.
# Both images are bookworm-slim, so the binary finds the same system libraries.
# `node22 --version` gates the layer.
COPY --from=node:22-bookworm-slim /usr/local/bin/node /usr/local/bin/node22
RUN node22 --version

# hawkshaw — CLI installed from upstream GitHub release. PREFIX=/usr/local
# needs root, so it runs here before the switch to the `builder` user below.
RUN curl -fsSL https://github.com/stojanovic/hawkshaw/releases/download/v0.1.0/install.sh \
  | VERSION=0.1.0 PREFIX=/usr/local sh

# Timezone
ENV TZ=UTC
RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

# Builder user
RUN groupadd builder \
  && useradd -m -d /builder -g builder -s /bin/bash builder

USER builder
WORKDIR /builder
RUN mkdir -p /builder/.local/bin
# Debian ships `bat` as `batcat` (the `bat` name collides with another package).
# Symlink it back to `bat` on PATH so the command works in every shell.
RUN ln -s /usr/bin/batcat /builder/.local/bin/bat
RUN npm config set prefix '~/.local/'
ENV PATH=/builder/.local/bin/:$PATH
ENV USE_BUILTIN_RIPGREP=0

# pnpm — keep the pin in sync with Zodac's packageManager field
RUN npm install -g pnpm@10.33.2

# Claude Code CLI. Its auth lives in /builder/.claude — persisted via the
# `zodac-claude` named volume in devtools/Makefile.
RUN curl -fsSL https://claude.ai/install.sh | bash

# pnpm content-addressable store — persisted via the `zodac-pnpm-store` named
# volume in devtools/Makefile
ENV PNPM_HOME=/builder/.local/share/pnpm
ENV PATH=$PNPM_HOME:$PATH

# Lean 4 via elan, toolchain pinned to v4.36.0. Zodac's lean-toolchain file
# pins the same version; keep the two in sync (CI installs the version that
# file names). Retried with a clean ~/.elan between attempts, because the
# toolchain download can die mid-stream; `lean --version` gates the layer so
# an exhausted loop still fails the build. --no-modify-path because
# ~/.elan/bin is put on PATH below.
RUN for i in 1 2 3; do \
    rm -rf /builder/.elan && \
    curl --proto '=https' --tlsv1.2 -sSf --retry 5 \
      https://raw.githubusercontent.com/leanprover/elan/v4.5.0/elan-init.sh \
      | sh -s -- -y --default-toolchain leanprover/lean4:v4.36.0 --no-modify-path && \
    break; \
    echo "elan attempt $i failed, retrying in 15s"; sleep 15; \
  done && \
  /builder/.elan/bin/lean --version
ENV PATH=/builder/.elan/bin:$PATH

RUN npm config set fund false

ENTRYPOINT ["/bin/bash"]