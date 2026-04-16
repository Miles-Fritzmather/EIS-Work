import type { ReactNode } from "react";
import type { SqlColumnAffinity, SqlMeta } from "./sqlTypes";

export interface FormattedCell {
	content: ReactNode;
	/** Native tooltip / accessibility */
	title: string;
}

const ISO_DATE_START = /^\d{4}-\d{2}-\d{2}/;

function trimDisplayString(s: string): string {
	return s.replace(/\s+/g, " ").trim();
}

function tryParseIsoDate(value: string): Date | null {
	if (!ISO_DATE_START.test(value)) return null;
	const t = Date.parse(value);
	if (Number.isNaN(t)) return null;
	const d = new Date(t);
	if (Number.isNaN(d.getTime())) return null;
	return d;
}

function formatDateValue(d: Date): { text: string; title: string } {
	const hasTime =
		d.getUTCHours() !== 0 ||
		d.getUTCMinutes() !== 0 ||
		d.getUTCSeconds() !== 0 ||
		d.getUTCMilliseconds() !== 0;

	const dateFmt = new Intl.DateTimeFormat(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
	const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		timeZone: "UTC",
	});

	const text = hasTime ? dateTimeFmt.format(d) : dateFmt.format(d);
	return { text, title: d.toISOString() };
}

function formatNumberValue(n: number): { text: string; title: string } {
	const isInt = Number.isInteger(n);
	const fmt = new Intl.NumberFormat(undefined, {
		maximumFractionDigits: isInt ? 0 : 8,
	});
	const text = fmt.format(n);
	return { text, title: text };
}

function formatBlobValue(buf: Uint8Array): { text: string; title: string } {
	const previewLen = Math.min(8, buf.length);
	const hex = Array.from(buf.subarray(0, previewLen))
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
	const text = previewLen > 0 ? `0x${hex}… (binary)` : "(empty binary)";
	const title = `${buf.length} byte(s)`;
	return { text, title };
}

function singleFkForColumn(
	sqlMeta: SqlMeta | undefined,
	columnId: string,
): { refTable: string; refColumn: string } | null {
	if (!sqlMeta) return null;
	const hit = sqlMeta.foreignKeys.find(
		(fk) => fk.fromColumn === columnId && !fk.composite,
	);
	if (!hit) return null;
	return { refTable: hit.refTable, refColumn: hit.refColumn };
}

function isCompositeFkColumn(
	sqlMeta: SqlMeta | undefined,
	columnId: string,
): boolean {
	if (!sqlMeta) return false;
	return sqlMeta.foreignKeys.some(
		(fk) => fk.fromColumn === columnId && fk.composite,
	);
}

function columnAffinity(
	sqlMeta: SqlMeta | undefined,
	columnId: string,
): SqlColumnAffinity | undefined {
	return sqlMeta?.columnInfo[columnId]?.affinity;
}

/** Heuristic when `sqlMeta` is absent (non-SQL sources; app is SQLite-only today). */
function heuristicAffinity(value: unknown): SqlColumnAffinity | undefined {
	if (typeof value === "number" && Number.isFinite(value)) return "numeric";
	if (typeof value === "bigint") return "integer";
	if (typeof value === "string" && tryParseIsoDate(value)) return "text";
	return undefined;
}

/**
 * Plain-text fragments used for column filtering. Foreign-key columns resolve
 * both the stored id and the display label from `fkLabels`.
 */
export function getCellFilterHaystacks(
	columnId: string,
	value: unknown,
	sqlMeta?: SqlMeta,
): string[] {
	if (value === null || value === undefined) return [];

	const fk = singleFkForColumn(sqlMeta, columnId);
	if (fk && sqlMeta) {
		const key = String(value);
		const parts = new Set<string>();
		parts.add(key);
		const label = sqlMeta.fkLabels[fk.refTable]?.[fk.refColumn]?.[key];
		if (label !== undefined && label !== "") parts.add(label);
		return [...parts];
	}

	return [String(value)];
}

export function formatCellValue(
	columnId: string,
	value: unknown,
	sqlMeta?: SqlMeta,
): FormattedCell {
	if (value === null || value === undefined) {
		return {
			content: (
				<span className="text-slate-400 italic text-xs" aria-label="Null">
					—
				</span>
			),
			title: "Null",
		};
	}

	const compositeFk = isCompositeFkColumn(sqlMeta, columnId);
	const fk = singleFkForColumn(sqlMeta, columnId);

	if (fk) {
		const key = String(value);
		const label = sqlMeta?.fkLabels[fk.refTable]?.[fk.refColumn]?.[key];
		const refTitle = `${fk.refTable}.${fk.refColumn}`;
		if (label !== undefined) {
			return {
				content: (
					<span className="text-blue-600 underline decoration-dotted underline-offset-2">
						{label}
					</span>
				),
				title: `id: ${key} · ${refTitle}`,
			};
		}
		const inner = formatNonFkCore(columnId, value, sqlMeta, compositeFk);
		return {
			content: (
				<span className="text-slate-500 underline decoration-dotted decoration-slate-400 underline-offset-2">
					{inner.content}
				</span>
			),
			title: `No matching row · ${refTitle} · ${inner.title}`,
		};
	}

	return formatNonFkCore(columnId, value, sqlMeta, compositeFk);
}

function formatNonFkCore(
	columnId: string,
	value: unknown,
	sqlMeta: SqlMeta | undefined,
	compositeFk: boolean,
): FormattedCell {
	const affinity =
		columnAffinity(sqlMeta, columnId) ?? heuristicAffinity(value);

	if (value instanceof Uint8Array) {
		const { text, title } = formatBlobValue(value);
		const titleOut = compositeFk ? `Composite foreign key · ${title}` : title;
		return {
			content: <span className="font-mono text-xs text-slate-600">{text}</span>,
			title: titleOut,
		};
	}

	if (typeof value === "bigint") {
		const text = value.toString();
		const titleOut = compositeFk ? `Composite foreign key · ${text}` : text;
		return {
			content: <span className="tabular-nums">{text}</span>,
			title: titleOut,
		};
	}

	if (typeof value === "number" && Number.isFinite(value)) {
		const { text, title } = formatNumberValue(value);
		const titleOut = compositeFk ? `Composite foreign key · ${title}` : title;
		return {
			content: <span className="tabular-nums">{text}</span>,
			title: titleOut,
		};
	}

	const str = String(value);

	if (
		(affinity === "text" || affinity === "numeric" || affinity === undefined) &&
		typeof value === "string"
	) {
		const d = tryParseIsoDate(str);
		if (d) {
			const { text, title } = formatDateValue(d);
			const titleOut = compositeFk ? `Composite foreign key · ${title}` : title;
			return {
				content: <span className="tabular-nums">{text}</span>,
				title: titleOut,
			};
		}
	}

	if (
		(affinity === "integer" || affinity === "real" || affinity === "numeric") &&
		typeof value === "string"
	) {
		const n = Number(str);
		if (str !== "" && Number.isFinite(n)) {
			const { text, title } = formatNumberValue(n);
			const titleOut = compositeFk ? `Composite foreign key · ${title}` : title;
			return {
				content: <span className="tabular-nums">{text}</span>,
				title: titleOut,
			};
		}
	}

	const display = trimDisplayString(str);
	const titleOut = compositeFk ? `Composite foreign key · ${display}` : display;
	return {
		content: display,
		title: titleOut,
	};
}
