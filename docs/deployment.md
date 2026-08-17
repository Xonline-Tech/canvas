# Private Compose Deployment

The deployment has two explicit profiles:

- `bundled-s3` starts PostgreSQL, Valkey, and MinIO with persistent named volumes.
- `external-s3` does not create MinIO. `STORAGE_ENDPOINT` must resolve from the internal dependency network to a separately operated S3-compatible service.

Only Caddy publishes a host port. PostgreSQL, Valkey, MinIO, and every application process remain on private Compose networks.

## Required Inputs

Set `SOURCE_URL` to the public Corresponding Source location and `SOURCE_REVISION` to the exact 40-character Git object used for the image. The image exposes both values at `/legal/source` and records them in OCI labels.

Provide these external secret files:

- `POSTGRES_PASSWORD_FILE`
- `STORAGE_ACCESS_KEY_ID_FILE`
- `STORAGE_SECRET_ACCESS_KEY_FILE`
- `MASTER_KEY_FILE`
- `SESSION_SECRET_FILE`
- `MINIO_STORAGE_ACCESS_KEY_ID_FILE`
- `MINIO_STORAGE_SECRET_ACCESS_KEY_FILE`

Secret files must be regular files, must not be symlinks, and must have no group or other permission bits. Application secret files must be owned by UID/GID `10001:10001`; the two MinIO credential files must be owned by `1000:1000`. Local Compose cannot apply secret `uid`, `gid`, or `mode` metadata to bind-mounted files, so ownership and mode are operator responsibilities. Do not put secret values in `.env`, Compose YAML, image arguments, labels, or command lines.

Select exactly one profile when starting the stack:

```sh
/usr/bin/docker compose --profile bundled-s3 up -d --build --wait
/usr/bin/docker compose --profile external-s3 up -d --build --wait
```

## External S3

The external service operator owns availability, authentication policy, encryption, bucket creation, versioning, lifecycle policy, capacity, backup, and recovery. The application remains unready until the configured endpoint is reachable. Selecting `external-s3` does not provide a fallback MinIO service.

## Availability Boundary

This is a single-node deployment with a single-host failure domain. It is not highly available. Production operators must provide host monitoring, disk-capacity alerts, off-host backups, restore exercises, and maintenance procedures for every persistent dependency.
