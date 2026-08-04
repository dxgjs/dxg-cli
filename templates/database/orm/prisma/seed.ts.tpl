import { prisma } from "{{ libAlias }}/prisma";

async function main() {
  // Seed your database here
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error("✖ Error while seeding", e);
    await prisma.$disconnect();
    process.exit(1);
  });