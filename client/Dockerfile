# syntax=docker/dockerfile:1
# Dependabot updates the pinned digests.
ARG NODE_IMAGE=node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
ARG NGINX_IMAGE=nginxinc/nginx-unprivileged:1.30-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
# Skip Git hook installation; pnpm comes from `packageManager` via corepack.
ENV CI=true LEFTHOOK=0 npm_config_store_dir=/pnpm/store
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS development
COPY . .
EXPOSE 8031
CMD ["pnpm", "exec", "vite", "--host", "0.0.0.0"]

FROM deps AS build
COPY . .
# Type checking and tests run in CI; the image only bundles. Source maps, if enabled, stay out of the image.
RUN pnpm exec vite build && find dist -name '*.map' -delete

FROM ${NGINX_IMAGE} AS production
LABEL org.opencontainers.image.description="uyecast web interface" \
      org.opencontainers.image.licenses="MIT"
# Apply Alpine security fixes that the pinned base image does not include yet.
USER root
RUN apk upgrade --no-cache
USER 101
# NGINX_RESOLVER is Docker's embedded DNS; override it outside Docker.
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp/nginx \
    API_UPSTREAM=http://server:8030 \
    NGINX_RESOLVER=127.0.0.11
COPY nginx/templates /etc/nginx/templates
COPY nginx/conf.d/default.conf /etc/nginx/conf.d/default.conf
COPY --chmod=0755 nginx/entrypoint.d/16-runtime-config.envsh /docker-entrypoint.d/
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
