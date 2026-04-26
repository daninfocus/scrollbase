# Scrollbase — project conventions for Claude Code

## Naming
- Project name: **Scrollbase** (capital S, lowercase b) — use this in titles, docs, comments, log messages
- Repo / folder: `scrollbase`
- Docker Compose project name: `scrollbase`
- Postgres database name: `scrollbase`
- Contact email: `[email protected]`
- Copyright line: `Copyright (c) 2026 daninfocus`

## Licence
- Licence: **AGPL v3** — never suggest MIT or any other licence
- LICENSE file contains the official AGPL v3 text (fetched from gnu.org) with the copyright line updated to `Copyright (C) 2026 daninfocus`
- README licence badge:
  ```
  [![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)
  ```
- LICENCE_NOTICE.md signals dual-licensing intent (AGPL for open use; separate commercial licence for hosted services)
- If fetching the AGPL v3 text is needed again: `curl -s https://www.gnu.org/licenses/agpl-3.0.txt > LICENSE`
