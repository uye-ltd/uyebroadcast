# Deployment

uyecast runs at `cast.uye.rocks` behind infra-edge, open to the VPN and the LAN only. `compose.yaml` is the local model of it; the production manifests belong to infra-ansible.

**Status:** deployed on 2026-12-25. The database `uyecat` has its schema but no data, so the search for tracks finds nothing yet.

## Architecture

```
browser ─ pages ────────▶ edge ─▶ client nginx
        └ /auth/, /api/ ─▶ edge ─▶ uye-gate ─▶ server ─▶ Postgres
                                               server ◀▶ RabbitMQ ◀▶ uyeradio
```

## Images and releases

A push to `main` runs the checks, then builds and signs two images: `ghcr.io/uye-ltd/uyecast-{server,client}`, tagged with the commit SHA and then `latest` (`.github/workflows/deploy.yml`). The executor on the server installs them.

## Containers

| Service | Image user | Port | Networks |
| --- | --- | --- | --- |
| `uyecast-server` | 10001 | 8030 | `uyecast` (internal), `postgres-net`, `auth-net`, `gate-net`, `telemetry-net`, `rabbitmq-net` |
| `uyecast-client` | 101 (`nginx`) | 8080, published as `127.0.0.1:8018` | `uyecast` (internal), a non-internal network for the port |

Both run with a read-only root filesystem, a tmpfs on `/tmp`, `cap_drop: [ALL]`, and `no-new-privileges`. Neither needs a volume. Healthchecks are part of the images. `GET /ready` of the server also checks Postgres, and reports the uyecat catalogue and the broker without failing on them. `UYECAST_DEMO_AUDIO_DIR` stays unset in production.

## Database

Database `uyecast` with two roles, provisioned by infra-postgres:

| Role | Use |
| --- | --- |
| `uyecast_owner` | owns the database; runs the migrations at server start |
| `uyecast_app` | runtime; row access to the tables of the owner |

The migrations create the trusted extension `btree_gist`, which the owner of the database may do.

The server also reads the schema `published` of the database `uyecat` as `uyecast_app`. PgBouncer
must serve `uyecat` to that role, and the role must exist before uyecat's grant migration runs.

## Broker

The shared RabbitMQ of infra-rabbitmq, on `rabbitmq-net`, vhost `/`, user `uyecast`. That repository
creates the topology of [docs/contracts](contracts/README.md) and the user; the server redeclares the
same topology when it connects. The user needs:

| Permission | Regex |
| --- | --- |
| configure | `^(uyecast\|uyeradio\|uyeradio\.schedule(\.dlq)?\|uyecast\.aired(\.dlq)?)$` |
| write | `^(uyecast\|uyecast\.aired\|uyeradio\.schedule)$` |
| read | `^(uyecast\|uyeradio\|uyecast\.aired)$` |

Without write on `amq.default` the user can redeclare the queues but cannot create a missing one with
dead-lettering: RabbitMQ must have the topology before the server starts.

(`\|` is a plain `|` in the regex.) Run one broker user per application; uyeradio has its own.

## Settings

Secrets are marked; [README "Credentials"](../README.md#credentials) explains them. All server settings are listed in [server/.env.example](../server/.env.example), client settings in [client/.env.example](../client/.env.example).

| Container | Variable | Value |
| --- | --- | --- |
| server | `UYECAST_ENVIRONMENT` | `production` |
| | `UYECAST_DATABASE__URL` | secret, role `uyecast_app` at `pgbouncer:6432/uyecast`, `postgresql+asyncpg://` |
| | `UYECAST_DATABASE__MIGRATION_URL` | secret, role `uyecast_owner` at `postgres:5432/uyecast`, `postgresql+psycopg://`; past PgBouncer |
| | `UYECAST_CATALOG__URL` | secret, role `uyecast_app` at `pgbouncer:6432/uyecat`, `postgresql+asyncpg://`; optional, read-only |
| | `UYECAST_BROKER__URL` | secret, `amqp://uyecast:<password>@rabbitmq:5672/`; optional |
| | `UYECAST_ALLOWED_HOSTS` | `["cast.uye.rocks","uyecast-server"]` |
| | `UYECAST_KEYCLOAK__ISSUER` | `https://auth.uye.rocks/realms/uye` |
| | `UYECAST_KEYCLOAK__INTERNAL_URL` | `http://keycloak:8080/realms/uye` |
| | `UYECAST_OTLP_ENDPOINT` | `http://alloy-gateway:4318/v1/traces`, the full path |
| client | `API_UPSTREAM` | `http://uyecast-server:8030` |
| uye-gate | `APP_SITES__UYECAST__HOST` | `cast.uye.rocks` |
| | `APP_SITES__UYECAST__UPSTREAM` | `http://uyecast-server:8030` |
| | `APP_SITES__UYECAST__CLIENT_ID` | `uyecast` |
| | `APP_SITES__UYECAST__CLIENT_SECRET` | secret, the secret of the Keycloak client |

Set the uye-gate variables of the site together: an incomplete site stops uye-gate for every site.

## Edge

| Path of `cast.uye.rocks` | Upstream | Notes |
| --- | --- | --- |
| `/auth/` | uye-gate | never log the query string, it carries a one-time code |
| `/api/` | uye-gate | |
| `/live`, `/ready` | none, 404 | the client image proxies them for local use |
| everything else | client | |

Allow the VPN and the LAN only. Allow request bodies of 11 MiB to `/api/v1/covers` (cover uploads). Keep the original `Host` and overwrite the `X-Forwarded-*` headers. The client image sends the security headers ([client/nginx](../client/nginx/templates/snippets/security-headers.conf.template)); the edge adds HSTS and `X-Request-ID` and no CSP of its own.

`/metrics` is scraped over `telemetry-net` by the labels `uye.telemetry.scrape`, `uye.telemetry.port` (`8030`), and `uye.telemetry.job` of the server.

## Backup

Back up the Postgres database `uyecast`; it also holds the cover images.

## Rollout

A push to `main` is a release: the executor on the server installs it within minutes. Changes of the manifests, settings, or networks go through infra-ansible.

The order of a first installation, its commands and checks, and the way back are in the README of infra-ansible, "uyecast and tg-alerter". After it, an editor calls `POST /api/v1/days/send` once: it sends the channel list and the ready days to the radio.

uyecat has no release on the server. After a migration there, run `uyecat-schema.yml` of infra-ansible; it copies no data.

## Rollback

Set the earlier image digests or SHA tags and recreate the containers. A release with a database migration cannot be rolled back by the image alone.
