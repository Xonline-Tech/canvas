# Notices

This distribution is licensed under **AGPL-3.0-only**. The complete license text is in `LICENSE`.

This software is a modified work developed for the AI Infinite Canvas Platform. It includes unmodified vendored reference material from `https://github.com/Xonline-Tech/infinite-canvas.git` at revision `d58b989c4f7e21a313e4eeddb93a9702c21520af`. Detailed file-level provenance is recorded in `THIRD_PARTY.yml`. No project-level copyright notice was observed in that reference, so none is invented here.

Network users may obtain the Corresponding Source for the running image from the machine-readable `/legal/source` endpoint. Each image records an immutable `SOURCE_URL` and `SOURCE_REVISION`; those values identify the exact source location and revision used to build it. Operators distributing a modified image are responsible for publishing complete corresponding source at that URL and revision and for preserving this notice.

The bundled Compose topology is single-node and has a single-host failure domain. It does not provide high availability. Operators are responsible for external dependency availability, backups, restore testing, capacity monitoring, and secure secret-file provisioning.
