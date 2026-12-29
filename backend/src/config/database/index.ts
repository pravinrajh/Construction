import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import { env } from '../env/index.js';

type MysqlConnection = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
};

export function parseMysqlUrl(databaseUrl: string): MysqlConnection {
  let parsed: URL;

  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid MySQL connection string.');
  }

  if (parsed.protocol !== 'mysql:') {
    throw new Error('DATABASE_URL must use the mysql scheme.');
  }

  const database = decodeURIComponent(parsed.pathname.replace(/^\//, ''));

  if (!parsed.hostname || !parsed.username || !database) {
    throw new Error('DATABASE_URL must include a user, host, and database name.');
  }

  const port = parsed.port ? Number(parsed.port) : 3306;

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error('DATABASE_URL port is invalid.');
  }

  return {
    host: parsed.hostname,
    port,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database,
  };
}

const connection = parseMysqlUrl(env.DATABASE_URL);

const adapter = new PrismaMariaDb({
  host: connection.host,
  port: connection.port,
  user: connection.user,
  password: connection.password,
  database: connection.database,
  connectionLimit: 10,
  connectTimeout: 3000,
  acquireTimeout: 3000,
  allowPublicKeyRetrieval: true,
});

export const prisma = new PrismaClient({ adapter });

export function withTransaction<T>(
  work: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(work);
}
