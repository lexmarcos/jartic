FROM node:22-alpine AS builder
ARG VITE_API_URL=http://localhost:8080
ENV VITE_API_URL=$VITE_API_URL
WORKDIR /build/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci
COPY apps/web ./
COPY assets /build/assets
RUN npm run build

FROM nginx:alpine
COPY --from=builder /build/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

USER nginx
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=5 \
  CMD wget --quiet --output-document=- http://127.0.0.1:8080/healthz || exit 1
