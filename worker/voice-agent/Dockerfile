# This is an example Dockerfile that builds a minimal container for running LK Agents
# For more information on the build process, see https://docs.livekit.io/agents/ops/deployment/builds/
# syntax=docker/dockerfile:1

ARG NODE_VERSION=22
FROM node:${NODE_VERSION}-slim AS base

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN apt-get update -qq && apt-get install --no-install-recommends -y ca-certificates && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@10

FROM base AS build

WORKDIR /app

# Copy dependency files for Docker builds (named .docker.yaml here so pnpm
# does not warn about a nested pnpm-workspace.yaml inside the root workspace).
COPY package.json pnpm-lock.yaml ./
COPY pnpm-workspace.docker.yaml ./pnpm-workspace.yaml

RUN pnpm install --no-frozen-lockfile

RUN npx livekit-agents download-files

COPY . .

RUN pnpm build

RUN pnpm prune --prod

FROM base

ARG UID=10001
RUN adduser \
    --disabled-password \
    --gecos "" \
    --home "/app" \
    --shell "/sbin/nologin" \
    --uid "${UID}" \
    appuser

WORKDIR /app

COPY --from=build --chown=appuser:appuser /app /app

USER appuser

ENV NODE_ENV=production

CMD [ "pnpm", "start" ]