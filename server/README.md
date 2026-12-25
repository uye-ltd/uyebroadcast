# uyecast server

FastAPI service of uyecast, the programme scheduler of uye radio. Conventions are in
[AGENTS.md](AGENTS.md); the design is in [docs/architecture.md](docs/architecture.md).

## Run

Requires Python 3.14+, [uv](https://docs.astral.sh/uv/) and Postgres.

```bash
cp .env.example .env
uv sync --all-groups
uv run poe serve    # http://127.0.0.1:8030
uv run poe check
```

Startup applies pending migrations. `/live`, `/ready` and `/metrics` need no login; `/api/v1` is
open to editors only.

## Credentials

The values in `.env.example` are for a local database only.

### Database

1. Create the database `uyecast`, an owner role for migrations and an application role with
   data access only.
2. Set `UYECAST_DATABASE__URL` to
   `postgresql+asyncpg://<app role>:<password>@<host>:5432/uyecast`.
3. Set `UYECAST_DATABASE__MIGRATION_URL` to
   `postgresql+psycopg://<owner role>:<password>@<host>:5432/uyecast`.

### Login

Keycloak issues the access tokens; the server holds no secret for it.

1. In the realm, create the client `uyecast` with the client role `editor`.
2. Add to its access token the audience `uyecast-api`, the client roles as the claim `roles`,
   and the claim `preferred_username`.
3. Set `UYECAST_KEYCLOAK__ISSUER` and `UYECAST_KEYCLOAK__INTERNAL_URL`.
4. Assign the role `editor` to each editor.

For local work set `UYECAST_DEV_USER=demo` instead and open `/auth/login`.
