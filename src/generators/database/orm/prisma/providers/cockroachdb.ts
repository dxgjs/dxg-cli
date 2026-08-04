// CockroachDB provider
// https://www.prisma.io/docs/prisma-orm/add-to-existing-project/cockroachdb
// Officially uses the same driver adapter as PostgreSQL (@prisma/adapter-pg / PrismaPg).
// This is not a generic factorization — it's the explicit recommendation from Prisma docs.
// See: https://www.prisma.io/docs/orm/overview/databases/database-drivers

import type { PrismaProviderTemplate } from "../interfaces";
import { postgresqlProvider } from "./postgresql";

export const cockroachdbProvider: PrismaProviderTemplate = {
  ...postgresqlProvider,
  provider: "cockroachdb",
};
