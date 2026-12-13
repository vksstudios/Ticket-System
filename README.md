<div align="center">

<img src="assets/relaydesk-hero.svg" alt="Relaydesk — one calm workspace for every customer conversation" width="100%">

# Relaydesk

### Support that keeps every conversation moving.

One shared help desk for every brand. Customers write in from your page or email; your team works from one tenant-aware workspace.

<a href="http://localhost:3000"><strong>Open the local app →</strong></a>

<br>

![Node.js 20.6+](https://img.shields.io/badge/Node.js-20.6%2B-69d995?style=flat-square&labelColor=111311&color=69d995)
![No dependencies](https://img.shields.io/badge/runtime-no%20dependencies-69d995?style=flat-square&labelColor=111311&color=69d995)
![License CC0](https://img.shields.io/badge/license-CC0-69d995?style=flat-square&labelColor=111311&color=69d995)

</div>

---

## A support desk that fits your brand

Relaydesk gives each organization its own private workspace while keeping the manager experience in one place. Sign in with your workspace credentials and the ticket list, inbox, customers, and API key all belong to that organization.

| Customer side | Team side | Developer side |
| --- | --- | --- |
| Branded ticket request page | Shared inbox and ticket dashboard | Tenant-scoped REST API |
| Email ticket intake | Search, prioritize, assign, reply, resolve | Simple JSON requests |
| Automatic ticket reference | Customer and conversation history | Workspace API keys |

The interface uses true black, restrained green accents, crisp outlines, and subtle grid texture for an OLED-friendly dark theme.

## Get started

**Requirements:** Node.js 20.6 or later. There are no package dependencies to install.

```sh
npm start
```

Then visit [http://localhost:3000](http://localhost:3000). The first local start creates `data/store.json` with two sample workspaces. Ticket and workspace data persists there; deleting the file resets the local sample data.

### Try a workspace

| Workspace | Password | Customer request form |
| --- | --- | --- |
| Northstar Mobility | `northstar-demo` | [`/demo?tenant=northstar`](http://localhost:3000/demo?tenant=northstar) |
| Fieldnote Goods | `fieldnote-demo` | [`/demo?tenant=fieldnote`](http://localhost:3000/demo?tenant=fieldnote) |

Or choose **Create a workspace** from the sign-in screen. Workspace sign-up requires an organization domain and an owner email on that domain.

## Integrate a website

Use the public request endpoint for browser forms. It needs a workspace slug and never exposes a secret key in customer-side code:

```js
const response = await fetch("https://your-relaydesk-host/api/public/tickets", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    tenant: "northstar",
    name: "Alex Morgan",
    email: "alex@example.com",
    subject: "Help with my order",
    description: "My order has not arrived yet."
  })
});

const { data: ticket } = await response.json();
console.log(ticket.id); // Ticket reference to show the customer
```

For trusted server integrations, authenticate with the workspace API key. See **Integrations → API guide** in the app.

```sh
curl -X POST http://localhost:3000/api/tickets \
  -H 'x-api-key: YOUR_WORKSPACE_API_KEY' \
  -H 'Content-Type: application/json' \
  -d '{"subject":"Order question","description":"Please help me.","email":"alex@example.com","name":"Alex Morgan"}'
```

### API at a glance

All ticket reads and writes are scoped to the authenticated workspace.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an organization workspace and owner account |
| `POST` | `/api/auth/login` | Sign in to a workspace |
| `GET` | `/api/me` | Read the active workspace |
| `GET` | `/api/overview` | Read ticket counts and recent tickets |
| `GET` | `/api/tickets?status=open&q=order` | Search and filter tickets |
| `POST` | `/api/tickets` | Create a ticket with a workspace key |
| `POST` | `/api/public/tickets` | Create a ticket from a customer website form |
| `PATCH` | `/api/tickets/:id` | Update status, priority, or assignee |
| `POST` | `/api/tickets/:id/replies` | Add a conversation reply; email it when Gmail is connected |
| `GET` | `/api/integrations` | Read workspace integration settings |

Tickets use `open`, `in_progress`, or `resolved` statuses and `low`, `normal`, `high`, or `urgent` priority.

## Connect Gmail

Each workspace owner can connect a support mailbox from **Integrations → Connect Gmail**. Relaydesk polls the connected inbox every 90 seconds, avoids duplicate Gmail message IDs, turns matching organization-domain messages into tickets, and sends acknowledgements. Unknown senders are asked for their organization; their reply is checked against the workspace directory. Replies posted from a ticket are emailed through the connected mailbox.

1. Enable the Gmail API in Google Cloud and configure the OAuth consent screen with Gmail read and send scopes.
2. Copy `.env.example` to `.env` and set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REDIRECT_URI`, and a long random `GMAIL_TOKEN_ENCRYPTION_KEY`.
3. For local testing with an installed/desktop OAuth client, use the loopback redirect `http://localhost:3000`. The flow uses PKCE.
4. For a hosted service, create a separate **Web application** OAuth client and set the exact redirect URL to `https://your-domain/auth/google/callback`.
5. Restart Relaydesk, sign in, and connect Gmail from the Integrations page.

Refresh tokens are encrypted at rest. Gmail read scopes may require Google verification before the app can be used by general users. OAuth consent and policy approval are deployment requirements.

The optional parsed-email endpoint `POST /api/email/ingest` requires `EMAIL_INGEST_SECRET` and the `x-ingest-secret` header. Gmail API quotas can be no-cost within some setups, but free usage is not guaranteed.

## Project map

```text
server.js           HTTP server, tenant API, Gmail OAuth and ticket storage
public/index.html   Manager and sign-in app shell
public/app.js       Workspace dashboard and customer request page
public/styles.css   Base layout and component styles
public/theme.css    OLED dark and restrained neo-brutalist theme
public/docs.md      Short API reference
assets/             README hero illustration
```

## Production status

This repo is a working local starter, **not yet ready for a public SaaS launch**. It uses a single-process JSON store, in-memory sessions and rate limits, demo accounts, and workspace registration without domain ownership verification. Before storing real customer tickets, use a transactional database, verified owner/domain onboarding, durable sessions and email jobs, managed secrets, backups, audit logs, key rotation, and production-specific abuse and network controls. Use HTTPS and rotate every demo credential.

