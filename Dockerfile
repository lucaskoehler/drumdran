# Drum und Dran: Oberfläche und kleiner Node-Server, keine weiteren Abhängigkeiten
FROM node:22-alpine

RUN apk add --no-cache su-exec tzdata

WORKDIR /app
COPY package.json ./
COPY server ./server
COPY web ./web
COPY docker/entrypoint.sh /usr/local/bin/drumdran-entrypoint
RUN chmod 755 /usr/local/bin/drumdran-entrypoint && mkdir -p /data

ARG REVISION=""
ARG VERSION=""
ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/data \
    DRUMDRAN_REVISION=$REVISION \
    DRUMDRAN_VERSION=$VERSION

EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health >/dev/null || exit 1

ENTRYPOINT ["drumdran-entrypoint"]
CMD ["node", "server/index.js"]
