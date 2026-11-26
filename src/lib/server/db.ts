import {
  createPool,
  type FieldPacket,
  type Pool,
  type PoolOptions,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";

type PoolFactory<T> = (options: PoolOptions) => T;

export type SqlValue = string | number | boolean | null | Date;

export type DbClient = {
  execute<T extends RowDataPacket[] | ResultSetHeader = RowDataPacket[]>(
    sql: string,
    values?: SqlValue[],
  ): Promise<[T, FieldPacket[]]>;
};

export function createDbPool<T>(databaseUrl: string, factory: PoolFactory<T>): T;
export function createDbPool(databaseUrl: string): Pool;
export function createDbPool<T>(
  databaseUrl: string,
  factory?: PoolFactory<T>,
): Pool | T {
  const url = new URL(databaseUrl);

  if (url.protocol !== "mysql:" && url.protocol !== "mysql2:") {
    throw new Error("DATABASE_URL must use MySQL");
  }

  const options: PoolOptions = {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    waitForConnections: true,
    connectionLimit: 10,
  };

  return factory ? factory(options) : createPool(options);
}
