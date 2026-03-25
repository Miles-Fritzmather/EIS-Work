import { DataSource } from '../types';

const WASM_URL = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.12.0/sql-wasm.wasm';

export async function parseSQLite(file: File): Promise<DataSource[]> {
  // Dynamic import keeps sql.js out of the main bundle and avoids Vite ESM issues
  const { default: initSqlJs } = await import('sql.js').catch(() => {
    throw new Error('Failed to load the SQLite engine. Check your internet connection and try again.');
  });

  const SQL = await initSqlJs({ locateFile: () => WASM_URL }).catch(() => {
    throw new Error('Failed to fetch the SQLite WASM file. Check your internet connection and try again.');
  });

  const buffer = await file.arrayBuffer();
  const db = new SQL.Database(new Uint8Array(buffer));

  const tablesResult = db.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  );

  if (!tablesResult.length || !tablesResult[0].values.length) {
    db.close();
    return [];
  }

  const tableNames = tablesResult[0].values.map((row) => row[0] as string);

  const dataSources: DataSource[] = tableNames.map((tableName) => {
    const result = db.exec(`SELECT * FROM "${tableName}" LIMIT 50000`);
    if (!result.length) {
      return { id: crypto.randomUUID(), name: tableName, columns: [], rows: [] };
    }

    const { columns, values } = result[0];
    const rows = values.map((row) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col, i) => { obj[col] = row[i]; });
      return obj;
    });

    return { id: crypto.randomUUID(), name: tableName, columns, rows };
  });

  db.close();
  return dataSources;
}
