import initSqlJs from 'sql.js';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import type {
  DataSource,
  SqlColumnAffinity,
  SqlColumnInfo,
  SqlForeignKeyMeta,
  SqlMeta,
} from '../types';

const ROW_LIMIT = 50000;
const LABEL_MAX_LEN = 80;

function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

function sqliteAffinity(declaredType: string): SqlColumnAffinity {
  const t = declaredType.toUpperCase();
  if (t.includes('INT')) return 'integer';
  if (t.includes('CHAR') || t.includes('CLOB') || t.includes('TEXT')) return 'text';
  if (t.includes('BLOB')) return 'blob';
  if (t.includes('FLOA') || t.includes('REAL') || t.includes('DOUB')) return 'real';
  return 'numeric';
}

function truncateLabel(s: string): string {
  if (s.length <= LABEL_MAX_LEN) return s;
  return `${s.slice(0, LABEL_MAX_LEN - 1)}…`;
}

const NAME_HINT = /^(name|title|label|description)$/i;

interface TableColumnRow {
  cid: number;
  name: string;
  type: string;
  notnull: number;
  pk: number;
}

function pragmaColIndex(columns: string[], name: string): number {
  const lower = name.toLowerCase();
  const i = columns.findIndex((c) => c.toLowerCase() === lower);
  return i;
}

function parseTableInfo(db: {
  exec: (sql: string) => { columns: string[]; values: unknown[][] }[];
}, tableName: string): TableColumnRow[] {
  const r = db.exec(`PRAGMA table_info(${quoteIdent(tableName)})`);
  if (!r.length) return [];
  const { columns, values } = r[0];
  const idx = {
    cid: pragmaColIndex(columns, 'cid'),
    name: pragmaColIndex(columns, 'name'),
    type: pragmaColIndex(columns, 'type'),
    notnull: pragmaColIndex(columns, 'notnull'),
    pk: pragmaColIndex(columns, 'pk'),
  };
  return values.map((row) => ({
    cid: Number(idx.cid >= 0 ? row[idx.cid] : row[0]),
    name: String(idx.name >= 0 ? row[idx.name] : row[1]),
    type: String((idx.type >= 0 ? row[idx.type] : row[2]) ?? ''),
    notnull: Number(idx.notnull >= 0 ? row[idx.notnull] : row[3]),
    pk: Number(idx.pk >= 0 ? row[idx.pk] : row[5]),
  })).sort((a, b) => a.cid - b.cid);
}

function tableInfoToColumnMeta(rows: TableColumnRow[]): Record<string, SqlColumnInfo> {
  const out: Record<string, SqlColumnInfo> = {};
  for (const row of rows) {
    const declared = row.type || '';
    out[row.name] = {
      declaredType: declared,
      affinity: sqliteAffinity(declared),
      primaryKey: row.pk !== 0,
    };
  }
  return out;
}

interface FkPragmaRow {
  id: number;
  seq: number;
  refTable: string;
  from: string;
  to: string;
}

function parseForeignKeyList(db: {
  exec: (sql: string) => { columns: string[]; values: unknown[][] }[];
}, tableName: string): SqlForeignKeyMeta[] {
  const r = db.exec(`PRAGMA foreign_key_list(${quoteIdent(tableName)})`);
  if (!r.length || !r[0].values.length) return [];

  const { columns, values } = r[0];
  const idx = {
    id: pragmaColIndex(columns, 'id'),
    seq: pragmaColIndex(columns, 'seq'),
    table: pragmaColIndex(columns, 'table'),
    from: pragmaColIndex(columns, 'from'),
    to: pragmaColIndex(columns, 'to'),
  };

  const raw: FkPragmaRow[] = values.map((row) => {
    const id = idx.id >= 0 ? row[idx.id] : row[0];
    const seq = idx.seq >= 0 ? row[idx.seq] : row[1];
    const refTable = idx.table >= 0 ? row[idx.table] : row[2];
    const from = idx.from >= 0 ? row[idx.from] : row[3];
    const to = idx.to >= 0 ? row[idx.to] : row[4];
    return {
      id: Number(id),
      seq: Number(seq),
      refTable: String(refTable),
      from: String(from),
      to: String(to),
    };
  });

  const byConstraint = new Map<number, FkPragmaRow[]>();
  for (const row of raw) {
    if (!byConstraint.has(row.id)) byConstraint.set(row.id, []);
    byConstraint.get(row.id)!.push(row);
  }

  const metas: SqlForeignKeyMeta[] = [];
  for (const group of byConstraint.values()) {
    group.sort((a, b) => a.seq - b.seq);
    const composite = group.length > 1;
    for (const g of group) {
      metas.push({
        fromColumn: g.from,
        refTable: g.refTable,
        refColumn: g.to,
        composite,
      });
    }
  }
  return metas;
}

function rowLabel(
  row: Record<string, unknown>,
  refColumn: string,
  orderedCols: { name: string; affinity: SqlColumnAffinity; primaryKey: boolean }[],
): string {
  const pkVal = row[refColumn];
  const nonPk = orderedCols.filter((c) => !c.primaryKey);

  const namedText = nonPk.find((c) => NAME_HINT.test(c.name) && c.affinity === 'text');
  if (namedText) {
    const v = row[namedText.name];
    if (v != null && v !== '') return truncateLabel(String(v));
  }

  const firstText = nonPk.find((c) => c.affinity === 'text');
  if (firstText) {
    const v = row[firstText.name];
    if (v != null && v !== '') return truncateLabel(String(v));
  }

  if (nonPk.length > 0) {
    const v = row[nonPk[0].name];
    if (v != null && v !== '') return truncateLabel(String(v));
  }

  return truncateLabel(String(pkVal ?? ''));
}

function buildFkLabelsForRef(
  rows: Record<string, unknown>[],
  refColumn: string,
  orderedCols: { name: string; affinity: SqlColumnAffinity; primaryKey: boolean }[],
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const row of rows) {
    const key = row[refColumn];
    if (key === null || key === undefined) continue;
    const k = String(key);
    if (Object.prototype.hasOwnProperty.call(map, k)) continue; // first row wins
    map[k] = rowLabel(row, refColumn, orderedCols);
  }
  return map;
}

type TableData = { columns: string[]; rows: Record<string, unknown>[] };

function loadAllTableData(
  db: { exec: (sql: string) => { columns: string[]; values: unknown[][] }[] },
  tableNames: string[],
): Map<string, TableData> {
  const out = new Map<string, TableData>();
  for (const tableName of tableNames) {
    const result = db.exec(`SELECT * FROM ${quoteIdent(tableName)} LIMIT ${ROW_LIMIT}`);
    if (!result.length) {
      out.set(tableName, { columns: [], rows: [] });
      continue;
    }
    const { columns, values } = result[0];
    const rows = values.map((row) => {
      const obj: Record<string, unknown> = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
    out.set(tableName, { columns, rows });
  }
  return out;
}

function buildGlobalFkLabels(
  tableNames: string[],
  tableData: Map<string, TableData>,
  tableInfos: Map<string, TableColumnRow[]>,
  allForeignKeys: Map<string, SqlForeignKeyMeta[]>,
): SqlMeta['fkLabels'] {
  const fkLabels: SqlMeta['fkLabels'] = {};
  const needed = new Set<string>();

  for (const tableName of tableNames) {
    for (const fk of allForeignKeys.get(tableName) ?? []) {
      if (fk.composite) continue;
      needed.add(`${fk.refTable}\n${fk.refColumn}`);
    }
  }

  for (const key of needed) {
    const [refTable, refColumn] = key.split('\n');
    if (!tableData.has(refTable)) continue;

    const infoRows = tableInfos.get(refTable) ?? [];
    const orderedCols = infoRows.map((r) => ({
      name: r.name,
      affinity: sqliteAffinity(r.type || ''),
      primaryKey: r.pk !== 0,
    }));

    const { rows } = tableData.get(refTable)!;
    const inner = buildFkLabelsForRef(rows, refColumn, orderedCols);
    if (!fkLabels[refTable]) fkLabels[refTable] = {};
    fkLabels[refTable][refColumn] = inner;
  }

  return fkLabels;
}

export async function parseSQLite(file: File): Promise<DataSource[]> {
  const SQL = await initSqlJs({
    locateFile: (fileName) => (fileName.endsWith('.wasm') ? sqlWasmUrl : fileName),
  }).catch(() => {
    throw new Error('Failed to initialize SQLite. Try refreshing the page.');
  });

  const buffer = await file.arrayBuffer();
  const db = new SQL.Database(new Uint8Array(buffer));

  const tablesResult = db.exec(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );

  if (!tablesResult.length || !tablesResult[0].values.length) {
    db.close();
    return [];
  }

  const tableNames = tablesResult[0].values.map((row) => row[0] as string);
  const groupId = crypto.randomUUID();

  const tableInfos = new Map<string, TableColumnRow[]>();
  const allForeignKeys = new Map<string, SqlForeignKeyMeta[]>();

  for (const tableName of tableNames) {
    tableInfos.set(tableName, parseTableInfo(db, tableName));
    allForeignKeys.set(tableName, parseForeignKeyList(db, tableName));
  }

  const tableData = loadAllTableData(db, tableNames);
  const fkLabels = buildGlobalFkLabels(tableNames, tableData, tableInfos, allForeignKeys);

  const dataSources: DataSource[] = tableNames.map((tableName) => {
    const { columns, rows } = tableData.get(tableName)!;
    const columnInfo = tableInfoToColumnMeta(tableInfos.get(tableName) ?? []);
    const foreignKeys = allForeignKeys.get(tableName) ?? [];

    const sqlMeta: SqlMeta = {
      groupId,
      columnInfo,
      foreignKeys,
      fkLabels,
    };

    return {
      id: crypto.randomUUID(),
      name: tableName,
      columns,
      rows,
      sqlMeta,
    };
  });

  db.close();
  return dataSources;
}
