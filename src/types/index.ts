export type SqlColumnAffinity =
  | 'integer'
  | 'real'
  | 'text'
  | 'blob'
  | 'numeric';

export interface SqlColumnInfo {
  declaredType: string;
  affinity: SqlColumnAffinity;
  /** SQLite `table_info.pk` (1 if part of primary key) */
  primaryKey: boolean;
}

export interface SqlForeignKeyMeta {
  fromColumn: string;
  refTable: string;
  refColumn: string;
  composite: boolean;
}

/** Present when the data came from SQLite via `parseSQLite`. */
export interface SqlMeta {
  groupId: string;
  columnInfo: Record<string, SqlColumnInfo>;
  foreignKeys: SqlForeignKeyMeta[];
  /** refTable → refColumn → serialized PK value → display label (first row wins on duplicate keys) */
  fkLabels: Record<string, Record<string, Record<string, string>>>;
}

export interface DataSource {
  id: string;
  name: string;
  columns: string[];
  rows: Record<string, unknown>[];
  sqlMeta?: SqlMeta;
}

export type PageView = 'table' | 'analytics';
