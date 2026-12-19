# syntax=docker/dockerfile:1.7
# Two stages: Node builds the static bundle, then an unprivileged nginx
# serves it. The final image has no Node, no shell tools beyond busybox,
# runs as UID 101 and listens on 8080, so it fits the "restricted" Pod
# Security Standard and a read-only root filesystem.

ARG NODE_VERSION=22
ARG NGINX_VERSION=1.29

FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Behind a TLS-inspecting proxy, pass its CA as a build secret:
#   docker build --secret id=npm_ca,src=/path/to/ca.crt --build-arg HTTPS_PROXY=... .
RUN --mount=type=cache,target=/root/.npm \
    --mount=type=secret,id=npm_ca,required=false \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; \
    npm ci --no-audit --no-fund
COPY tsconfig.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

FROM nginxinc/nginx-unprivileged:${NGINX_VERSION}-alpine AS runtime
ARG VERSION=dev
LABEL org.opencontainers.image.title="agent-ops-dashboard" \
      org.opencontainers.image.description="Agent ops console: React + three.js dashboard served by nginx" \
      org.opencontainers.image.source="https://github.com/hazoma12/agent-ops-dashboard" \
      org.opencontainers.image.version="${VERSION}"
COPY deploy/nginx/nginx.conf /etc/nginx/nginx.conf
COPY deploy/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY deploy/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build --chown=101:101 /app/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
