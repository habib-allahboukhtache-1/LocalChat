import { afterAll } from 'vitest';
import { PrismaClient } from '@prisma/client';
import path from 'path';

// Override the DATABASE_URL to use a test database
const TEST_DB_PATH = path.join(__dirname, '../test.db');
process.env.DATABASE_URL = `file:${TEST_DB_PATH}`;
process.env.OLLAMA_BASE_URL = 'http://localhost:11434'; // Ensure tests have a consistent base URL

const prisma = new PrismaClient();

afterAll(async () => {
  // Clean up connection
  await prisma.$disconnect();
});
