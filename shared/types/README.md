# RETAILQ - Shared Types

This folder is reserved for cross-service type definitions and contracts
that multiple parts of the RETAILQ system (backend, frontend, AI service,
CV service) need to agree on — for example:

- API response envelope shapes (`{ success, statusCode, message, data, meta }`)
- Shared enums (order status, stock status, alert severity) as they are
  introduced in future phases
- OpenAPI/JSON-Schema exports generated from the Prisma schema, for
  consumption by the Python microservices

**Phase 1 note:** No cross-language type contracts are needed yet, since
Phase 1 only introduces authentication and user management. This folder
is scaffolded now so future phases (Inventory, Sales, AI Insights, CV
Analytics) have a designated place to add shared contracts without
restructuring the repository.

## What is shared today

`shared/constants/roles.json` is the real, enforced source of truth for the
role names (and their hierarchy). The backend reads it through
`shared/constants/roles.js`; the frontend imports the JSON directly. The
Prisma `UserRole` enum cannot import it, so `backend/tests/shared-roles.test.js`
fails if the enum and the JSON disagree.
