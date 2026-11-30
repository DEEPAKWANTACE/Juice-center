import { PrismaClient } from "@prisma/client";
import { globalSingleton } from "./singleton";

// One connection pool per process, shared by every route and page (see singleton.ts).
export const db = globalSingleton("prisma", () => new PrismaClient());
