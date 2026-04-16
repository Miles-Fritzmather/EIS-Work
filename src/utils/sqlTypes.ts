export type SqlColumnAffinity =
	| "integer"
	| "real"
	| "text"
	| "blob"
	| "numeric";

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

export type ScrollMode = "pages" | "infinite";
export type Column = string;
export type TableId = string;

export type DataTablePreferences = {
	hideColumns: Column[];
	scrollMode: ScrollMode;
	showRowNumbers: boolean;
};

export const defaultDataTablePreferences: DataTablePreferences = {
	hideColumns: [],
	scrollMode: "pages",
	showRowNumbers: false,
};

/** Avoids redundant `setTables` updates when merged prefs match current (prevents hydration loops). */
export function dataTablePreferencesEqual(
	a: DataTablePreferences,
	b: DataTablePreferences,
): boolean {
	if (
		a.scrollMode !== b.scrollMode ||
		a.showRowNumbers !== b.showRowNumbers ||
		a.hideColumns.length !== b.hideColumns.length
	) {
		return false;
	}
	for (let i = 0; i < a.hideColumns.length; i++) {
		if (a.hideColumns[i] !== b.hideColumns[i]) return false;
	}
	return true;
}

export interface DataTable {
	id: TableId;
	name: string;
	columns: Column[];
	rows: Record<string, unknown>[];
	sqlMeta?: SqlMeta;
	preferences: DataTablePreferences;
}
