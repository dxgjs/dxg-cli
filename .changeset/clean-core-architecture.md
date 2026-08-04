---
"@dxgjs/cli": patch
---

Remove unused plugin registry scaffolding and dead planner/terminal exports to
reduce the internal architecture surface without changing CLI behavior.
Centralize TTY interaction policies and rename the template engine module for
clearer responsibilities.
Move independent Tailwind and shadcn detection into the shared detector layer
instead of coupling project analysis to generator internals.
Extract Prisma provider metadata from client generation and move Prisma
detection into the shared detector layer.
Move Better Auth detection into the shared detector layer and isolate its
Next.js proxy/middleware conventions for generator reuse.
Centralize idempotent package.json script updates shared by Prisma and Better
Auth.
