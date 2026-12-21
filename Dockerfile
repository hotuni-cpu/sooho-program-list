FROM node:22-bookworm-slim AS runtime
FROM python:3.12-slim-bookworm
COPY --from=runtime /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates libstdc++6 \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir Flask==3.1.3 waitress==3.0.2 "yt-dlp[default]" \
    && pip install --no-cache-dir --upgrade --pre --only-binary=:all: --no-deps yt-dlp \
    && node -v && yt-dlp --version && ffmpeg -version && ffprobe -version
WORKDIR /app
COPY server.py ui.html ./
ENV HOST11=0.0.0.0 PORT=8099 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8099
USER 65534:65534
CMD ["python","-u","server.py"]
