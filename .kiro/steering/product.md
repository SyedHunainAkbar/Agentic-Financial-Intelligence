# AFI: product context

Agentic Financial Intelligence measures how AI assistants recommend Capital One Quicksilver against competing flat rate cash back cards, monitors competitor pricing daily, and turns evidence into proposals a human must approve.

Primary user: card product or growth analyst. Approver: product owner.
Core principle: the system measures, flags and proposes. It never changes pricing, publishes content or contacts customers.
Core n8n path uses exactly two external integrations: Supabase Postgres and the managed OpenAI endpoint. The web app and MCP endpoint sit outside that path.
