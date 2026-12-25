# Sourced by lefthook (`rc` in lefthook.yml) before every hook command.
# Git hooks run without the interactive shell setup, so load the mise.toml tools when pnpm is missing.
if ! command -v pnpm >/dev/null 2>&1 && command -v mise >/dev/null 2>&1; then
  eval "$(mise env --shell bash)"
fi
