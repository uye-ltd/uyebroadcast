#!/bin/sh
# Provision the uyecast tenant on first start of the local Postgres container, mirroring
# infra-postgres postgres/tenant.sql: database `uyecast` owned by `uyecast_owner` (migrations),
# runtime role `uyecast_app` limited to row access in tables the owner creates.
# The postgres image runs this once, when the data volume is empty.
set -eu

psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  --set owner_password="$UYECAST_OWNER_PASSWORD" \
  --set app_password="$UYECAST_APP_PASSWORD" <<'SQL'
CREATE ROLE uyecast_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'owner_password';
CREATE ROLE uyecast_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'app_password';
CREATE DATABASE uyecast OWNER uyecast_owner;
ALTER DATABASE uyecast CONNECTION LIMIT 20;
REVOKE ALL ON DATABASE uyecast FROM PUBLIC;
GRANT CONNECT, TEMPORARY ON DATABASE uyecast TO uyecast_app;

\connect uyecast
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO uyecast_app;
ALTER DEFAULT PRIVILEGES FOR ROLE uyecast_owner
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO uyecast_app;
ALTER DEFAULT PRIVILEGES FOR ROLE uyecast_owner
  GRANT USAGE, SELECT ON SEQUENCES TO uyecast_app;
ALTER DEFAULT PRIVILEGES FOR ROLE uyecast_owner
  GRANT EXECUTE ON FUNCTIONS TO uyecast_app;
SQL
