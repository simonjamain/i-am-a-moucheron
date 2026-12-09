ARG NODE_IMAGE=node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY VERSION ./VERSION
COPY src ./src
COPY scripts/build-info.ts ./scripts/
COPY vite.config.ts ./
RUN npx vite build && npm prune --omit=dev \
  && node -e "import('@fails-components/webtransport-transport-http3-quiche').catch((error) => { console.error(error); process.exit(1); })"

FROM ${NODE_IMAGE} AS runtime
LABEL org.opencontainers.image.title="i am a moucheron" \
      org.opencontainers.image.description="Multiplayer game server: RAM state, Colyseus over WebTransport (UDP) or WebSocket"
WORKDIR /app
ENV NODE_ENV=production PORT=3000 WEBTRANSPORT_PORT=4433
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/src ./src
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/VERSION ./VERSION
USER node
EXPOSE 3000/tcp 4433/udp
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"
ENTRYPOINT ["node"]
CMD ["src/app/server/index.js"]
