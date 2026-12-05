import { $ } from "bun";
import { toPrisma } from "./toPrisma";

/**
 * Writes the schema for a database provider and generates the Prisma client
 * from it.
 *
 * Needs no config and no database, so CI can run it before a type check. The
 * client is not committed, and without it `client.ts` has nothing to import.
 */
export async function generateClient(provider: string) {
  await toPrisma({ datasource: { provider } });
  await $`bunx --package prisma@7.8.0 prisma generate --schema ${import.meta.dir}/schemas/schema.prisma`;
}

if (import.meta.main) await generateClient(process.argv[2] ?? "postgresql");
