# PERN Frontend - Production Nginx Build
FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm ci

# Copy source
COPY . .

# Vite reads VITE_* at BUILD time -- pass the proxy target as a build
# argument, never via a copied .env file (see .dockerignore).
ARG VITE_PROXY_TARGET=http://localhost:3000
ENV VITE_PROXY_TARGET=$VITE_PROXY_TARGET

# Build the app
RUN npm run build

# Production image
FROM nginx:alpine

# Copy built files
COPY --from=builder /app/dist /usr/share/nginx/html

# Custom nginx config for SPA
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]