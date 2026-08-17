FROM node:24-bookworm-slim@sha256:3638d9a6fe4030bd716be989438248074489337ba3275657f93595428be4fc03

ARG SOURCE_URL
ARG SOURCE_REVISION
LABEL org.opencontainers.image.source=$SOURCE_URL \
      org.opencontainers.image.revision=$SOURCE_REVISION \
      org.opencontainers.image.licenses="AGPL-3.0-only"

RUN groupadd --system --gid 10001 canvas \
    && useradd --system --uid 10001 --gid canvas --home-dir /nonexistent --shell /usr/sbin/nologin canvas \
    && mkdir -p /app/runtime \
    && chown -R canvas:canvas /app

COPY --chown=canvas:canvas LICENSE NOTICE.md /app/
COPY --chown=canvas:canvas deploy/runtime /app/runtime

ENV NODE_ENV=production \
    PORT=8080 \
    SOURCE_URL=$SOURCE_URL \
    SOURCE_REVISION=$SOURCE_REVISION
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD ["node", "-e", "require('node:http').get('http://127.0.0.1:8080/health/live',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"]
CMD ["node", "--experimental-strip-types", "/app/runtime/src/main.ts"]
