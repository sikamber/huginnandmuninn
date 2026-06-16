# Muninn

Personal AI task manager (FastAPI + pydantic-ai backend, React/Vite frontend).

## Deployment

The app is built as a Docker image and published to GHCR
(`ghcr.io/sikamber/huginnandmuninn`). `docker-compose.yml` runs it behind a
Caddy reverse proxy with basic auth (see `.env.example` for required
variables).

### Build and push

From a machine with the repo checked out:

```sh
docker login ghcr.io -u sikamber   # one-time; needs a PAT with write:packages scope
docker compose build app
docker compose push app
```

### Launch on the server

Copy the `deploy/` folder to the server — it's self-contained, no source
checkout required:

```sh
scp -r deploy user@server:~/muninn
```

Then on the server:

```sh
cd ~/muninn
cp .env.example .env   # fill in real values
docker compose pull app
docker compose up -d
```

`caddy` is pulled from Docker Hub automatically on first `up`. To roll out a
newly pushed `app` image later, repeat `pull` + `up -d`.

`deploy/docker-compose.yml`, `deploy/Caddyfile`, and `deploy/.env.example`
are copies of the root files (minus the `build:` step, since the server only
pulls images) — keep them in sync if you change the root versions.
