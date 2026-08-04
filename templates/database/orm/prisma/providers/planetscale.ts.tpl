import "dotenv/config";

import { PrismaPlanetScale } from "@prisma/adapter-planetscale";
import { PrismaClient } from "{{ libAlias }}/generated/prisma/client";

const adapter = new PrismaPlanetScale({
  url: process.env.DATABASE_URL,
});

export const prisma = new PrismaClient({
  adapter,
});
