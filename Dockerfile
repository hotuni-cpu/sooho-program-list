FROM ghcr.io/imputnet/cobalt:11
USER root
RUN apk add --no-cache python3 py3-pip ffmpeg ca-certificates && python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir Flask==3.1.3 waitress==3.0.2
WORKDIR /srv/sooho
COPY server.py ui.html status.cjs ./
ENV HOST11=0.0.0.0 PORT=8099 PYTHONDONTWRITEBYTECODE=1 COBALT11=1
EXPOSE 8099
USER node
CMD ["/opt/venv/bin/python","-u","server.py"]
