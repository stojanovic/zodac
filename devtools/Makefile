MAKEFILE_DIR:=$(dir $(abspath $(lastword $(MAKEFILE_LIST))))
PROJECT_DIR=$(abspath $(MAKEFILE_DIR)/../)
DOCKER_IMAGE_NAME ?= zodac/zodac
DOCKER_PLATFORM ?= linux/arm64
DOCKER_IMAGE_DIR ?= docker
PROFILE ?= dev
# Stable container name so the container is reachable at a predictable
# `<name>.orb.local` and `make attach` can target it by name. `--rm` on the
# `shell` target removes it on exit, so re-running reuses the name cleanly.
CONTAINER_NAME ?= zodac-$(PROFILE)
docker-image: docker/Dockerfile
	docker build --platform $(DOCKER_PLATFORM) -t $(DOCKER_IMAGE_NAME) $(DOCKER_IMAGE_DIR)
init: docker-image
# The two `zodac-*` named volumes keep the pnpm store and Claude Code auth
# across container exits (the Dockerfile comments point here).
DOCKER_CMD=docker run --rm \
	--name $(CONTAINER_NAME) \
	--platform $(DOCKER_PLATFORM) \
	-v $(PROJECT_DIR):/workspace \
	-v zodac-pnpm-store:/builder/.local/share/pnpm \
	-v zodac-claude:/builder/.claude \
	--mount type=bind,source=/tmp,target=/tmp \
	--mount type=bind,source=$$TMPDIR,target=$$TMPDIR \
	-e PROJECT_DIR=/workspace \
	-w /workspace
DOCKER_ROOT_CMD=docker run \
	-u 0 \
	--platform $(DOCKER_PLATFORM) \
	-it
shell:
	$(DOCKER_CMD) \
	-e PS1="(zodac:$(PROFILE)) [\t] \w/ $$ " \
	-it $(DOCKER_IMAGE_NAME)
root:
	$(DOCKER_ROOT_CMD) $(DOCKER_IMAGE_NAME)
attach:
	@if [ -z "$$(docker ps -q -f name=^$(CONTAINER_NAME)$$ -f status=running)" ]; then \
		echo "No running '$(CONTAINER_NAME)' container — start one with 'make shell'."; exit 1; \
	fi; \
	docker exec -it -w /workspace $(CONTAINER_NAME) /bin/bash