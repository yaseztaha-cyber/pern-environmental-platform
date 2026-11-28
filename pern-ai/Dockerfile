FROM python:3.12-slim

WORKDIR /srv/pern-ai

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# LightGBM's native library needs the OpenMP runtime, which slim images lack
# (joblib.load of the forecast artifact fails with "libgomp.so.1: cannot open
# shared object file" without it).
RUN apt-get update && \
    apt-get install -y --no-install-recommends libgomp1 && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Bake the served model artifact + benchmark tables into the image. Without
# them the service starts but /v1/forecast honestly answers 503 (no model).
# Rebuild the image whenever models/forecast_artifact.joblib is rebuilt.
COPY models ./models

RUN useradd -u 1001 -m pern && \
    chown -R pern:pern /srv/pern-ai

USER pern

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
