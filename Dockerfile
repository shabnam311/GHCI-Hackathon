FROM node:22-slim AS web-builder
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    LITELLM_TELEMETRY=false \
    DO_NOT_TRACK=1 \
    LITELLM_LOG=ERROR

RUN useradd --create-home --shell /bin/bash biaslens
WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir --require-hashes -r requirements.txt

COPY api/ ./api/
COPY engine/ ./engine/
COPY proxy/ ./proxy/
COPY receipts/ ./receipts/
COPY packs/ ./packs/
COPY cli/ ./cli/
COPY eval/ ./eval/
COPY --from=web-builder /app/web/dist ./web/dist

RUN chown -R biaslens:biaslens /app
USER biaslens

EXPOSE 8000
CMD ["uvicorn", "api.main:app", "--host", "0.0.0.0", "--port", "8000"]
