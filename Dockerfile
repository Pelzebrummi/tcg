# syntax=docker/dockerfile:1

# The tag without a digest: every build brings the current security fixes of Node and Debian, and no image reaches a
# server before docker/smoke.sh has tried it.
FROM node:24-trixie-slim AS base
WORKDIR /app
COPY package.json ./

FROM base AS packages
COPY package-lock.json ./
# No package needs its install script, the native parts are included. The one of onnxruntime-node would only fetch
# 245 MB for graphics cards. Then everything goes that belongs to other systems or is C source.
RUN npm ci --ignore-scripts --omit=dev --no-audit --no-fund \
  && cd node_modules \
  && rm -rf \
    @img/sharp-*musl* \
    @img/sharp-wasm32 \
    better-sqlite3/deps \
    better-sqlite3/src \
    onnxruntime-node/bin/napi-v6/darwin \
    onnxruntime-node/bin/napi-v6/linux/arm64 \
    onnxruntime-node/bin/napi-v6/win32 \
  && find better-sqlite3/prebuilds -type f ! -name linux-x64.node -delete

FROM base AS web
COPY package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY vite.config.ts tsconfig*.json ./
COPY src src
ARG KARTEI_BUILD
RUN npm run build

FROM base
LABEL org.opencontainers.image.title="Kartei" \
  org.opencontainers.image.description="Selbst gehostete Sammlungsverwaltung für Sammelkarten" \
  org.opencontainers.image.source="https://github.com/Pelzebrummi/tcg" \
  com.centurylinklabs.watchtower.enable="true" \
  net.unraid.docker.webui="http://[IP]:[PORT:4280]/" \
  net.unraid.docker.icon="https://raw.githubusercontent.com/Pelzebrummi/tcg/main/src/web/public/icons/icon-512.png"
# The packages first and on their own: an update without new packages then only brings a few megabytes.
COPY --from=packages /app/node_modules node_modules
COPY THIRD-PARTY.md ./
COPY src/shared src/shared
COPY src/games src/games
COPY src/server src/server
COPY --from=web /app/dist dist
COPY docker/healthcheck.mjs docker/healthcheck.mjs
COPY --chmod=755 docker/entrypoint.sh /entrypoint.sh

ENV KARTEI_DATA=/config
EXPOSE 4280
# The long start period covers an update of the database. Once started, the app counts as healthy within seconds.
HEALTHCHECK --interval=60s --timeout=5s --start-period=180s --start-interval=3s --retries=3 \
  CMD ["node", "/app/docker/healthcheck.mjs"]
# Unraid's Tailscale switch copies both lines into the container once and keeps them. So they never change, and no
# argument contains a space.
ENTRYPOINT ["/entrypoint.sh"]
CMD ["node", "/app/src/server/main.ts"]

# Last, because it differs in every build.
ARG KARTEI_BUILD
ENV KARTEI_BUILD=$KARTEI_BUILD
