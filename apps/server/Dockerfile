FROM rust:1-bookworm AS builder
WORKDIR /build
COPY apps/server/Cargo.toml apps/server/Cargo.lock* ./
RUN mkdir src \
  && printf 'fn main() {}\n' > src/main.rs \
  && cargo build --release --locked
COPY apps/server/src ./src
RUN touch src/main.rs \
  && cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && groupadd --system jartic \
  && useradd --system --gid jartic --no-create-home jartic \
  && rm -rf /var/lib/apt/lists/*
COPY --from=builder --chown=jartic:jartic /build/target/release/jartic-server /usr/local/bin/jartic-server

USER jartic
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=5 \
  CMD curl --fail --silent --show-error http://127.0.0.1:8080/health || exit 1
CMD ["/usr/local/bin/jartic-server"]
