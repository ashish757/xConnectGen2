import * as path from "node:path";
import * as dotenv from "dotenv";
import { defineConfig } from "prisma/config";

// Explicitly load .env from the academic-service package directory
dotenv.config({ path: path.resolve(__dirname, ".env") });
dotenv.config();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL || "postgresql://placeholder:placeholder@localhost:5432/xconnect?schema=academic",
  },
});
