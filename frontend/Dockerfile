FROM node:20-alpine

WORKDIR /app

# Install deps dulu (cache layer)
COPY package.json package-lock.json* ./
RUN npm install

# Copy semua source
COPY . .

EXPOSE 28201

# Vite dev server di port 28201, host 0.0.0.0 agar bisa diakses dari luar container
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "28201"]
