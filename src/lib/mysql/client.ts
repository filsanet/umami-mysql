import type { PrismaMariaDb } from '@prisma/adapter-mariadb';
import debug from 'debug';
import {
  bindMySQLParams,
  getBooleanAliases,
  getIntAliases,
  MYSQL_SESSION_SQL,
  splitReturning,
  toMySQL,
} from './dialect';

const log = debug('umami:mysql');

type PoolConfig = Exclude<
  ConstructorParameters<typeof PrismaMariaDb>[0],
  string | { getConnection: unknown }
>;

/**
 * Builds a mariadb driver pool config from a mysql:// DATABASE_URL.
 *
 * Supported query parameters: connection_limit, pool_timeout (seconds),
 * connect_timeout (seconds), ssl (true) and sslaccept (accept_invalid_certs), which
 * mirror Prisma's MySQL URL options.
 */
export function getMySQLPoolConfig(connectionString: string): PoolConfig {
  const url = new URL(connectionString);
  const params = url.searchParams;
  const number = (name: string) => (params.has(name) ? Number(params.get(name)) : undefined);
  const seconds = (name: string) =>
    params.has(name) ? Number(params.get(name)) * 1000 : undefined;

  const ssl =
    params.get('ssl') === 'true' || params.has('sslaccept')
      ? { rejectUnauthorized: params.get('sslaccept') !== 'accept_invalid_certs' }
      : undefined;

  return {
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    connectionLimit: number('connection_limit'),
    acquireTimeout: seconds('pool_timeout'),
    connectTimeout: seconds('connect_timeout'),
    ...(ssl && { ssl }),
    // MySQL 8's default caching_sha2_password needs the server's RSA key on a
    // non-TLS connection whenever its auth cache is cold (e.g. after a restart).
    allowPublicKeyRetrieval: params.get('allowPublicKeyRetrieval') !== 'false',
    initSql: MYSQL_SESSION_SQL,
  };
}

interface DecimalLike {
  isInteger: () => boolean;
  toNumber: () => number;
}

const isDecimal = (value: unknown): value is DecimalLike =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as DecimalLike).isInteger === 'function' &&
  typeof (value as DecimalLike).toNumber === 'function';

/**
 * MySQL returns SUM() over integers as DECIMAL, where PostgreSQL returns bigint.
 * Whole DECIMAL values are returned as numbers so API responses keep their shape,
 * and 0/1 predicate columns as booleans. Columns cast to int come back as BIGINT
 * (MySQL has no 32-bit cast), so they are returned as numbers like PostgreSQL's int4.
 */
function normalizeRow(row: unknown, booleans: Set<string>, ints: Set<string>) {
  if (!row || typeof row !== 'object') return row;

  for (const [key, value] of Object.entries(row)) {
    if (booleans.has(key) && (value === 0 || value === 1 || typeof value === 'bigint')) {
      row[key] = Number(value) === 1;
    } else if (ints.has(key) && typeof value === 'bigint') {
      row[key] = Number(value);
    } else if (isDecimal(value) && value.isInteger() && Number.isSafeInteger(value.toNumber())) {
      row[key] = value.toNumber();
    }
  }

  return row;
}

const RAW_OPERATIONS = ['$queryRawUnsafe', '$executeRawUnsafe'];

/**
 * Prisma's JSON filters take the path as an array on PostgreSQL and as a JSON path
 * string on MySQL: { path: ['a', 'b'], equals } -> { path: '$.a.b', equals }.
 */
export function toMySQLJsonPaths(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toMySQLJsonPaths);

  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [
      key,
      key === 'path' && Array.isArray(v) && v.every(p => typeof p === 'string')
        ? `$${v.map(p => (/^\d+$/.test(p) ? `[${p}]` : `.${p}`)).join('')}`
        : toMySQLJsonPaths(v),
    ]),
  );
}

interface ExtendableClient {
  $extends: (extension: any) => unknown;
}

/**
 * Translates every PostgreSQL raw query sent through the client into MySQL, so
 * upstream code calling $queryRawUnsafe / $executeRawUnsafe works unchanged.
 * Returns the client untouched for other databases.
 */
export function withMySQLDialect<T extends ExtendableClient>(client: T): T {
  if (!process.env.DATABASE_URL?.startsWith('mysql:')) {
    return client;
  }

  return client.$extends({
    name: 'mysql-dialect',
    query: {
      async $allOperations({ operation, args, query }) {
        if (!RAW_OPERATIONS.includes(operation)) {
          const where = (args as { where?: unknown })?.where;

          return query(where ? { ...args, where: toMySQLJsonPaths(where) } : args);
        }

        const [sql, ...values] = args as [string, ...unknown[]];
        const run = (pgSql: string) => {
          const { query: mysqlSql, params } = bindMySQLParams(toMySQL(pgSql), values);

          if (process.env.LOG_QUERY) {
            log('MYSQL QUERY:\n', mysqlSql);
          }

          return query([mysqlSql, ...params]);
        };

        // No RETURNING in MySQL: upsert, then read the returned columns back by key.
        // Another write to the same row in between can show through.
        const returning = splitReturning(sql);
        const result = returning
          ? await run(returning.sql).then(() => run(returning.select))
          : await run(sql);

        if (!Array.isArray(result)) return result;

        const booleans = getBooleanAliases(sql);
        const ints = getIntAliases(sql);

        return result.map(row => normalizeRow(row, booleans, ints));
      },
    },
  }) as T;
}
