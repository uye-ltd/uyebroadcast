# Local development

## Services

| Service | Address | Started by |
| --- | --- | --- |
| Everything, with hot reload | ports below | `docker compose -f compose.dev.yaml up --build` |
| Postgres | 127.0.0.1:5435 | either Compose file; alone: `docker compose up -d postgres` |
| FastAPI | 127.0.0.1:8030 | `compose.dev.yaml` or `uv run poe serve` in `server/` |
| Vite | 127.0.0.1:8031 | `compose.dev.yaml` or `pnpm dev` in `client/` |
| Client image | 127.0.0.1:8032 | `docker compose up --build -d` (the whole stack from built images) |
| RabbitMQ | 127.0.0.1:5673, management 15673 | `--profile broker` with either Compose file |

- The catalogue of uyecat and demo audio are optional and off by default. Set `UYECAST_CATALOG__URL` and `UYECAST_DEMO_AUDIO_DIR` in `server/.env` for `poe serve`; the Compose files start neither ([catalogue](../../server/docs/catalogue.md)).
- RabbitMQ is optional too: the server connects only when `UYECAST_BROKER__URL` is set; the Compose files pass it on ([broker](../../server/docs/broker.md)).
- `scripts/postgres/init-tenant.sh` creates the database and roles when the Postgres volume is empty. The two Compose files are separate projects with separate volumes and both publish 5435: run one Postgres at a time.
- `compose.dev.yaml` mounts `server/src` and the client sources read-only and runs the `development` stage of each Dockerfile. Rebuild after a dependency change.
- Vite proxies `/api`, `/auth`, `/live`, and `/ready` to FastAPI (`DEV_API_PROXY_TARGET`).
- The client image proxies the same paths to `API_UPSTREAM` (default `http://server:8030`) and answers 404 for `/internal` and `/metrics`.
- `compose.auth.yaml` adds uye-gate and a stand-in edge (`scripts/login/edge.conf`) on 127.0.0.1:8033 and joins the network of a running infra-keycloak stack ([README "Credentials"](../../README.md#local-login-stack)).

## Hooks and CI

- `lefthook.yml` formats and lints staged files, scans for secrets, and checks commit messages. Its tools are pinned in `client/mise.toml`.
- The Claude Code hooks in `.claude/` format and check the edited file and, at Stop, run `poe quick` when server Python files changed; they do not replace `poe check` or `pnpm check`.
- `.github/workflows/server-ci.yml` and `client-ci.yml` run the checks, audits, image builds, and image scans on pull requests. `deploy.yml` calls them on a push to `main` and then releases the images ([deployment](../deployment.md)).
- Images are built from `server/` and `client/`. Lint Dockerfiles with `hadolint`, workflows with `actionlint`.
