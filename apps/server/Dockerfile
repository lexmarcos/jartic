FROM rust:1-bookworm AS builder
WORKDIR /build
COPY apps/server/Cargo.toml apps/server/Cargo.lock* ./
COPY apps/server/src ./src
RUN cargo build --release

FROM debian:bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=builder /build/target/release/jartic-server /usr/local/bin/jartic-server
EXPOSE 8080
CMD ["/usr/local/bin/jartic-server"]
