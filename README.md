# uyecast

The programme scheduler of uye radio: editors build programmes and episodes, plan the day of each
channel, and uyecast hands the schedule to uyeradio.

| Directory | Contents |
| --- | --- |
| [server/](server/) | FastAPI service, package `app` |
| [client/](client/) | React single-page application with its nginx image |
| [docs/contracts/](docs/contracts/) | Messages exchanged with uyeradio |

The site is private: it is open to editors on the VPN and the LAN. Signing in goes through uye-gate
and Keycloak. See [docs/deployment.md](docs/deployment.md).

## Local development

Requirements: Docker. One command starts everything with hot reload of server and client:

```bash
docker compose -f compose.dev.yaml up --build     # http://127.0.0.1:8031
```

The login button signs a demo user in. `docker compose -f compose.dev.yaml down` stops it; add `-v`
to also delete its data.

### Without containers

Postgres in Docker, server and Vite on the host; needs [uv](https://docs.astral.sh/uv/) and
[mise](https://mise.jdx.dev/).

```bash
docker compose up -d postgres

cd server
cp .env.example .env
uv sync --all-groups
uv run poe serve               # http://127.0.0.1:8030

cd ../client
mise install
pnpm install
pnpm dev                       # http://127.0.0.1:8031
```

For the local login set `UYECAST_DEV_USER=demo` in `server/.env`.

### The stack from built images

```bash
docker compose up --build --detach --wait         # http://127.0.0.1:8032
```

It runs hardened and as `production`, so it has no demo login.

### With the broker

The exchange with uyeradio is off unless `UYECAST_BROKER__URL` is set. From containers:

```bash
UYECAST_BROKER__URL=amqp://uyecast:uyecast@rabbitmq:5672/ \
  docker compose -f compose.dev.yaml --profile broker up --build
```

For the native workflow run `docker compose --profile broker up -d rabbitmq` and set
`UYECAST_BROKER__URL=amqp://uyecast:uyecast@127.0.0.1:5673/` in `server/.env`.

### Ports

| Port on 127.0.0.1 | Service | Started by |
| --- | --- | --- |
| 5435 | Postgres | both Compose files |
| 5673, 15673 | RabbitMQ and its management | `--profile broker` |
| 8030 | FastAPI | `compose.dev.yaml` or `poe serve` |
| 8031 | Vite | `compose.dev.yaml` or `pnpm dev` |
| 8032 | client nginx | `compose.yaml` |
| 8033 | stand-in edge | `compose.auth.yaml` |

### Compose variables

| Variable | Meaning |
| --- | --- |
| `UYECAST_CLIENT_PORT`, `UYECAST_POSTGRES_PORT` | Other published ports of `compose.yaml` |
| `UYECAST_RABBITMQ_PORT`, `UYECAST_RABBITMQ_MANAGEMENT_PORT` | Other ports of the broker |
| `UYECAST_ENVIRONMENT`, `UYECAST_DEV_USER` | For `compose.yaml`; the demo user needs `test` or `development` |
| `UYECAST_IMAGE_PREFIX`, `UYECAST_IMAGE_TAG` | Image names, `uyecast-*:local` by default |

## Verification

```bash
(cd server && uv run poe check)
(cd client && pnpm check && pnpm test:e2e)
```

Git hooks: `(cd client && pnpm exec lefthook install)`.

## Configuration

Server settings are `UYECAST_*` variables, listed in [server/.env.example](server/.env.example).
Client settings are `APP_*` variables, listed in [client/.env.example](client/.env.example).

## Credentials

In production infra-ansible generates these values on the server; the steps below are for other
installs.

### Postgres

`UYECAST_DATABASE__URL` (app role) and `UYECAST_DATABASE__MIGRATION_URL` (owner role) carry
passwords.

1. Local development: `docker compose up -d postgres` creates both roles with the passwords in
   `server/.env.example`. To change them, set `UYECAST_POSTGRES_PASSWORD`, `UYECAST_OWNER_PASSWORD`,
   and `UYECAST_APP_PASSWORD` before the first start, while the volume is empty.
2. Other installs: generate a password for each role with `openssl rand -hex 32`, create the roles
   and the `uyecast` database as [scripts/postgres/init-tenant.sh](scripts/postgres/init-tenant.sh)
   does, and put both DSNs in the server's secret environment. Never commit them.

### Catalogue of uyecat

`UYECAST_CATALOG__URL` carries the password of the reader role in the uyecat database. It is
optional.

1. Apply uyecat's migrations with the role `uyecast_app` already created; they grant it read
   access to the schema `published`. Check with
   `SELECT has_schema_privilege('uyecast_app', 'published', 'USAGE')` in the uyecat database.
2. Set `UYECAST_CATALOG__URL=postgresql+asyncpg://uyecast_app:<password>@<host>:5432/uyecat` in
   the server's secret environment (locally in `server/.env`). Never commit it.

### Keycloak client secret

uye-gate signs editors in as the Keycloak client `uyecast`; the server holds no secret for it.

1. In the realm `uye`, create the client `uyecast` with the client role `editor`; its access token
   carries the audience `uyecast-api`, the claim `roles`, and `preferred_username`.
2. Generate the secret with `openssl rand -hex 32`.
3. Give it to Keycloak as the secret of the client and to uye-gate as
   `APP_SITES__UYECAST__CLIENT_SECRET`. To rotate, change both together.
4. Assign the role `editor` to each editor.

### Local login stack

`compose.auth.yaml` needs `UYECAST_AUTH_NETWORK` (the network of a running infra-keycloak stack
with the client above), `UYE_GATE_DIR`, `UYECAST_CLIENT_SECRET`, and `GATE_ENCRYPTION_KEY`, generated
as uye-gate's README describes for `APP_ENCRYPTION_KEY`. Keep them in the shell, not in a file.

### RabbitMQ

`UYECAST_BROKER__URL` carries the password of uyecast's broker user. It is optional; without it
nothing is published or consumed, and `/ready` reports the broker as `disabled`.

1. Local development: the broker of `--profile broker` has the user `uyecast` with the password
   `uyecast`; override it with `UYECAST_RABBITMQ_PASSWORD` before the first start.
2. Other installs: generate a password with `openssl rand -hex 32` and create the user:
   `rabbitmqctl add_user uyecast <password>`.
3. Give it the permissions listed in [docs/deployment.md](docs/deployment.md#broker):
   `rabbitmqctl set_permissions -p / uyecast <configure> <write> <read>`.
   These rights do not create missing queues; on a broker without the topology of
   infra-rabbitmq allow `.*` for all three.
4. Put `UYECAST_BROKER__URL=amqp://uyecast:<password>@<host>:5672/` in the server's secret
   environment (percent-encode special characters). Never commit it.

## License

[MIT](LICENSE).
