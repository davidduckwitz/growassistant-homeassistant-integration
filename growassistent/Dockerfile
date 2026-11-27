# GrowAssistent als Home-Assistant-App – mit fertig übersetztem Programm (kein Rust-Build auf dem Gerät).
# Für schwache Geräte wie den Raspberry Pi 3: Home Assistant muss hier nur Node.js installieren und Dateien kopieren.
# Das Programm baut homeassistant/stage-local-app.ps1 auf dem PC (cargo zigbuild) und legt es unter bin/ ab.
# Home Assistant übergibt BUILD_ARCH (aarch64, armv7, amd64).

ARG BUILD_ARCH=aarch64
FROM alpine:3.21
ARG BUILD_ARCH
RUN apk add --no-cache nodejs ca-certificates tzdata
WORKDIR /app
COPY bin/growassistent-ha-${BUILD_ARCH} /app/growassistent-ha
COPY web /app/web
COPY homeassistant/worker /app/homeassistant/worker
COPY run.sh /run.sh
RUN chmod +x /run.sh /app/growassistent-ha
ENV GROWASSISTENT_WEB_DIR=/app/web \
    GROWASSISTENT_WORKER=/app/homeassistant/worker/worker.mjs \
    GROWASSISTENT_PORT=8099
EXPOSE 8099
CMD ["/run.sh"]
