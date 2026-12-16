FROM python:3.13-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DB_PATH=/data/fitness.db
RUN mkdir /data && chown 10001:10001 /data
COPY server.py accounts.py catalog.py credits.py exercises.tsv ./
COPY third_party/ third_party/
COPY scripts/zh.tsv scripts/cues.tsv scripts/
COPY static/ static/
COPY media/ media/
COPY LICENSE ./
USER 10001:10001
EXPOSE 8000
CMD ["python", "server.py"]
