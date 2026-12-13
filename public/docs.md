# Relaydesk API guide

Base URL: `http://localhost:3000/api`

## Authentication

For manager/server integrations, send `x-api-key: <workspace-api-key>`. Keep this key on a server. Login sessions can use `Authorization: Bearer <token>`. Every authenticated ticket endpoint is scoped to the credential's workspace.

## Create a ticket

`POST /tickets` (authenticated) or `POST /public/tickets` (public form, include workspace `tenant` slug).

```json
{
  "subject": "Package has not arrived",
  "description": "Tracking has not changed since Monday.",
  "email": "avery@example.com",
  "name": "Avery Reed"
}
```

`subject`, `description`, and a valid `email` are required. A successful request returns `201 Created` and `{ "data": ticket }`.

## List and update tickets

- `GET /tickets?status=open&q=package` (authenticated)
- `PATCH /tickets/:id` with `{ "status": "in_progress", "priority": "high", "assignee": "Jordan Lee" }` (authenticated)
- `GET /overview`, `GET /me`, and `GET /integrations` (authenticated)

Statuses: `open`, `in_progress`, `resolved`. Priorities: `low`, `normal`, `high`, `urgent`.

## Email adapter

`POST /email/ingest` accepts parsed messages with `from`, `subject`, and `text`. Match a sender's verified domain to a workspace. For an unmatched sender, the first response is `organization_required`; pass their stated `organization` on a subsequent request. The adapter returns `ticket_created` for a match or `unknown_organization` otherwise. The Gmail OAuth integration is available in **Integrations** when the Google client and encryption key are configured; it syncs inbox mail and sends acknowledgements and manager replies.

The email adapter requires `EMAIL_INGEST_SECRET` and the `x-ingest-secret` header. Gmail OAuth uses the configured server-side client secrets; refresh tokens are encrypted. The current Gmail integration polls the connected mailbox every 90 seconds.

## Errors

Errors use `{ "error": "message" }`. `401` indicates bad credentials; `404` indicates a missing ticket (including a ticket outside the caller's workspace); `400` indicates invalid input.
