FROM python:3.12-slim

# System deps: untuk paramiko (cryptography compile), curl untuk healthcheck
RUN apt-get update && apt-get install -y --no-install-recommends \
        gcc \
        libffi-dev \
        libssl-dev \
        curl \
        openssh-client \
        rsync \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# Buat folder data (akan di-mount lewat volume)
RUN mkdir -p /app/data

EXPOSE 28200

# --reload untuk dev hot-reload. Production: remove --reload, pakai gunicorn
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "28200", "--reload"]
