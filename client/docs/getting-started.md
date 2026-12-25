# Getting Started

[mise](https://mise.jdx.dev/) installs the pinned Node.js and pnpm from `mise.toml`.

```bash
mise install
pnpm install
pnpm dev           # http://127.0.0.1:8031; /api, /auth, /live, /ready go to the server on 8030
```

Set `DEV_API_PROXY_TARGET` in `.env` to proxy elsewhere, or `APP_ENABLE_MOCKS=true` to serve the API from MSW without a backend. All commands are listed in [AGENTS.md](../AGENTS.md).
