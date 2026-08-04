import "dotenv/config";

import { PrismaClient } from "{{ libAlias }}/generated/prisma/client";

export const prisma = new PrismaClient();
