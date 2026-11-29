# Architecture rules (do not break)

- The web app NEVER calls n8n. It writes to `afi.experiment_requests` or `afi.workflow_jobs`; n8n polls and claims work.
- All database access is server side (`app/src/lib/db.ts`). Never use NEXT_PUBLIC_ variables for secrets; never query the database from a client component.
- Use the most restricted role: the app uses `AFI_APP_DATABASE_URL` (role afi_app); `/api/mcp` uses `AFI_MCP_DATABASE_URL` (role afi_mcp_readonly).
- Every write route must call `requirePasscode()` from `app/src/lib/guard.ts`.
- Reference data (`afi.products`, `afi.product_attributes`) changes only through `afi.submit_rate_change()`.
- Prompts live in `afi.prompt_versions`; code must not hardcode or modify prompts.
- Schema changes go in a new numbered migration in `sql/`; never edit an applied migration.
- Every number shown in the UI must come from the database, not be typed into JSX.
