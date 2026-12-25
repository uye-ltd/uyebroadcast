# uyecast

The programme scheduler of uye radio: a FastAPI server and a React client, served at `cast.uye.rocks`.

- Check Git status before editing and preserve existing changes. Keep secrets and local `.env` files untracked.

## Where to find instructions

Before editing, read every guide that applies.

- Work in `client/` → [Frontend](client/AGENTS.md).
- Work in `server/`, including tests → [Backend](server/AGENTS.md).
- Work on messages exchanged with uyeradio → [RabbitMQ contract](docs/contracts/README.md).
- Work on `scripts/`, the Compose files, local services, or CI → [Local development](docs/agents/local-dev.md).
- Change production settings, images, ports, networks, roles, or edge routes → [Deployment](docs/deployment.md), in the same change.

## Contracts

`docs/contracts/` is the source of the RabbitMQ contract shared with uyeradio, which keeps a copy. Change the schema, the examples and both copies in one task; an incompatible change gets a new schema version.

## Commands

```bash
docker compose -f compose.dev.yaml up --build   # everything with hot reload
docker compose up -d postgres                   # Postgres alone, for the native workflow
(cd server && uv run poe check)                 # server gate
(cd client && pnpm check)                       # client gate
pnpm --dir client exec lefthook install         # Git hooks
```

## Local verification

- FastAPI listens on port 8030, Vite on 8031, the client container on 8032, the local Postgres on 5435, RabbitMQ on 5673 and 15673. Ports 5432–5434, 8000–8002, 8010–8026, and 8780–8782 belong to other projects; never bind them.
- Before reporting a change to the running application complete, confirm HTTP 200 on `:8030/live` and `:8031/`.

## Workflow

- A staged plan in [docs/plans](docs/plans/) is local and untracked. Read it before work and stop at the stage boundary.
- Commit messages follow Conventional Commits. After each significant, verified change, send a one-line English message and pause for the user to continue. Leave commit creation, amendments, and pushing to the user unless asked.
