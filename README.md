# Relaydesk

A multi-tenant ticket system with a shared manager workspace, customer ticket intake, a tenant-scoped REST API, encrypted per-workspace Gmail OAuth, incoming email polling, and customer email replies.

## Run locally

Requires Node.js 20.6 or newer. No package install is needed.

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). Ticket data persists in `data/store.json` (created on first run). Delete that file to reset the sample data. The manager and customer request form use a true-black OLED theme by default.

### Gmail setup

For local development with a Google **Desktop/Installed** OAuth client, set the loopback redirect URI to `http://localhost:3000`. The app uses PKCE for that flow. For hosted SaaS, create a separate **Web application** OAuth client and use `https://your-domain/auth/google/callback`; never use a desktop client's ID as the hosted app's OAuth client. Enable the Gmail API, add the Gmail read and send scopes to the consent screen, and configure `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REDIRECT_URI`, and a long random `GMAIL_TOKEN_ENCRYPTION_KEY`. Restart the server, sign in, then choose **Integrations → Connect Gmail**. Gmail is polled every 90 seconds while the server runs. Incoming senders whose domain matches a registered workspace become tickets; unmatched senders receive an organization prompt. Replies from the ticket manager are sent by the connected Gmail mailbox.

Google may require OAuth verification before general users can grant restricted Gmail scopes. The connected mailbox and app must comply with Google's OAuth and Gmail user-data policies. Production OAuth consent and verification are a deployment prerequisite.

### Demo workspaces

| Workspace | Password | Public intake |
| --- | --- | --- |
| Northstar Mobility | `northstar-demo` | `/demo?tenant=northstar` |
| Fieldnote Goods | `fieldnote-demo` | `/demo?tenant=fieldnote` |

Choose a workspace on the sign-in screen. Each login and API key is scoped to one tenant. The demo credentials and API keys are intentionally seeded for local evaluation; replace the demo identity store with real user accounts, password reset, roles, and key rotation before deployment.

## API

Base URL: `http://localhost:3000/api`

Authenticated routes accept `x-api-key: <workspace-key>` or `Authorization: Bearer <session-token>`. The example workspace keys are displayed in the manager under **Integrations**.

### Create a ticket from a server integration

```sh
curl -X POST http://localhost:3000/api/tickets \
  -H 'x-api-key: rd_live_northstar_demo_4f39c3' \
  -H 'Content-Type: application/json' \
  -d '{"subject":"Order has not arrived","description":"Tracking stopped updating.","email":"alex@example.com","name":"Alex Morgan"}'
```

Required fields: `subject`, `description`, and a valid `email`. `name` is optional. A successful response is `201` with `{ "data": ticket }`.

### Public website form

`POST /api/public/tickets` accepts the same fields plus `tenant`, set to the workspace slug. It does not require a secret key and should be protected with rate limiting, bot checks, and allowed-origin controls when deployed publicly.

### Other routes

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/login` | Create a manager session with `{ "tenant": "northstar", "password": "northstar-demo" }` |
| `POST` | `/api/auth/register` | Create a workspace and owner account |
| `GET` | `/api/me` | Current workspace details |
| `GET` | `/api/overview` | Workspace ticket counts and recent tickets |
| `GET` | `/api/tickets?status=open&q=delivery` | List/search workspace tickets |
| `PATCH` | `/api/tickets/:id` | Change `status`, `priority`, or `assignee` |
| `GET` | `/api/integrations` | Workspace email address and demo API key |
| `GET` | `/api/public/tenants` | Public workspace names/slugs for demo use |
| `POST` | `/api/email/ingest` | Accept a parsed email (adapter endpoint) |

Ticket statuses are `open`, `in_progress`, and `resolved`. Priorities are `low`, `normal`, `high`, and `urgent`. Authenticated ticket reads and updates are always tenant-filtered.

## Gmail email intake

Gmail uses OAuth authorization-code flow. Refresh tokens are encrypted at rest with `GMAIL_TOKEN_ENCRYPTION_KEY`. The server polls recent inbox mail every 90 seconds and deduplicates Gmail message IDs. It skips messages from the connected support mailbox and automated messages, creates tickets for sender domains present in the tenant directory, and sends an automatic acknowledgement. For an unmatched sender, it asks for the organization and checks the sender's follow-up thread against registered workspace names and slugs.

Example request body:

```json
{
  "from": "person@northstarmobility.com",
  "subject": "Charging issue",
  "text": "My charger is not responding."
}
```

For a sender whose domain does not match, a first call returns `organization_required` and a suggested reply. A follow-up request with `organization` returns either `ticket_created` or `unknown_organization` and a suggested response.

Gmail API calls may fall within no-cost quotas for some setups, but this does not guarantee zero cost: Google Cloud Pub/Sub, account limits, OAuth policies, and usage must be checked for the deployment.

Set `EMAIL_INGEST_SECRET` in the server environment and send it as `x-ingest-secret` to protect the optional adapter.

## Before a production launch

This repository is not yet production-ready for a public SaaS launch. It uses a single-process JSON file store and seeded demonstration workspace credentials/API keys, with in-memory sessions and rate limits. Before hosting real customer data, replace the demo identity and storage with a transactional database, real workspace/user provisioning and role-based access, persistent distributed sessions, key rotation/revocation, durable email jobs, audit logs/backups, verified organization domains, stronger public-form abuse controls, and deployment-specific origin/network policy. Use HTTPS, rotate every example credential, and set secrets in the hosting secret manager. Gmail read access requires Google OAuth review for general availability.
