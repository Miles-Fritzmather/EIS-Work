import {
	AlertTriangle,
	BarChart2,
	Check,
	ChevronDown,
	Crosshair,
	Download,
	HelpCircle,
	Layers,
	PieChart as PieIcon,
	RotateCcw,
	TrendingUp,
	X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	Area,
	AreaChart,
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Legend,
	Line,
	LineChart,
	Pie,
	PieChart,
	ResponsiveContainer,
	Scatter,
	ScatterChart,
	Tooltip,
	XAxis,
	YAxis,
} from "recharts";
import { useActiveTable } from "../providers/activeTable";
import type { DataTable } from "../utils/sqlTypes";

// ── Types ──────────────────────────────────────────────────────────────────────

type ChartType = "bar" | "line" | "area" | "pie" | "scatter";
type Aggregation = "count" | "sum" | "avg" | "min" | "max" | "stddev";
type BadgeType = "num" | "text" | "date" | "geo";
interface ClassifiedColumns {
	numeric: string[];
	categorical: string[];
	id: string[];
	date: string[];
	geo: string[];
}

interface DropdownOption {
	value: string;
	label: string;
	badge?: BadgeType;
}

const CHART_COLORS = [
	"#3b82f6",
	"#10b981",
	"#f59e0b",
	"#ef4444",
	"#8b5cf6",
	"#06b6d4",
	"#f97316",
	"#ec4899",
	"#84cc16",
	"#6366f1",
];

const BADGE_STYLES: Record<BadgeType, string> = {
	num: "bg-blue-50 text-blue-600 border-blue-100",
	text: "bg-emerald-50 text-emerald-600 border-emerald-100",
	date: "bg-violet-50 text-violet-600 border-violet-100",
	geo: "bg-amber-50 text-amber-600 border-amber-100",
};

// ── Column classification ─────────────────────────────────────────────────────

const ID_PATTERN = /^id$|_id$|Id$|^pk$|^rowid$/i;
const DATE_TYPE_PATTERN = /date|datetime|timestamp|time/i;
const DATE_VALUE_PATTERN = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/;
const GEO_NAME_PATTERN = /^(lat|latitude|lng|lon|long|longitude|coord)/i;

function looksLikeDate(val: unknown): boolean {
	if (val == null) return false;
	const s = String(val);
	return DATE_VALUE_PATTERN.test(s) && !isNaN(Date.parse(s));
}

function classifyColumns(source: DataTable): ClassifiedColumns {
	const result: ClassifiedColumns = {
		numeric: [],
		categorical: [],
		id: [],
		date: [],
		geo: [],
	};
	const meta = source.sqlMeta;

	if (meta) {
		const fkFromCols = new Set(meta.foreignKeys.map((fk) => fk.fromColumn));
		for (const col of source.columns) {
			const info = meta.columnInfo[col];
			if (!info) {
				result.categorical.push(col);
				continue;
			}

			if (info.primaryKey || fkFromCols.has(col)) {
				result.id.push(col);
				continue;
			}

			if (DATE_TYPE_PATTERN.test(info.declaredType)) {
				result.date.push(col);
				continue;
			}

			if (GEO_NAME_PATTERN.test(col)) {
				const sample = source.rows
					.slice(0, 20)
					.map((r) => Number(r[col]))
					.filter((n) => !isNaN(n));
				if (sample.length > 0 && sample.every((n) => n >= -180 && n <= 180)) {
					result.geo.push(col);
					continue;
				}
			}

			if (
				info.affinity === "integer" ||
				info.affinity === "real" ||
				info.affinity === "numeric"
			) {
				result.numeric.push(col);
			} else {
				const sample = source.rows
					.slice(0, 20)
					.map((r) => r[col])
					.filter((v) => v != null);
				if (sample.length > 0 && sample.every(looksLikeDate)) {
					result.date.push(col);
				} else {
					result.categorical.push(col);
				}
			}
		}
	} else {
		for (const col of source.columns) {
			if (ID_PATTERN.test(col)) {
				result.id.push(col);
				continue;
			}

			const sample = source.rows
				.slice(0, 20)
				.map((r) => r[col])
				.filter((v) => v != null);

			if (sample.length > 0 && sample.every(looksLikeDate)) {
				result.date.push(col);
				continue;
			}

			if (GEO_NAME_PATTERN.test(col)) {
				const nums = sample.map(Number).filter((n) => !isNaN(n));
				if (
					nums.length > 0 &&
					nums.every((n) => n >= -180 && n <= 180)
				) {
					result.geo.push(col);
					continue;
				}
			}

			const isNumeric = sample.some((v) => !isNaN(Number(v)));
			if (isNumeric) {
				result.numeric.push(col);
			} else {
				result.categorical.push(col);
			}
		}
	}

	return result;
}


// ── Outlier helpers (IQR) ─────────────────────────────────────────────────────

function iqrBounds(values: number[]): { low: number; high: number } | null {
	const nums = values.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b);
	if (nums.length < 4) return null;
	const q1 = nums[Math.floor(nums.length * 0.25)];
	const q3 = nums[Math.floor(nums.length * 0.75)];
	const iqr = q3 - q1;
	if (iqr === 0) return null;
	return { low: q1 - 1.5 * iqr, high: q3 + 1.5 * iqr };
}

function rowOutlierIndicesForColumn(
	rows: Record<string, unknown>[],
	col: string,
	exclude: Set<number>,
): { index: number; value: number }[] {
	const bounds = iqrBounds(
		rows.flatMap((row, i) => {
			if (exclude.has(i)) return [];
			const n = Number(row[col]);
			return Number.isNaN(n) ? [] : [n];
		}),
	);
	if (!bounds) return [];
	const out: { index: number; value: number }[] = [];
	rows.forEach((row, i) => {
		if (exclude.has(i)) return;
		const n = Number(row[col]);
		if (Number.isNaN(n)) return;
		if (n < bounds.low || n > bounds.high) out.push({ index: i, value: n });
	});
	return out;
}

function scatterOutlierIndices(
	rows: Record<string, unknown>[],
	xCol: string,
	yCol: string,
	exclude: Set<number>,
): { index: number; reason: string }[] {
	const xs: number[] = [];
	const ys: number[] = [];
	rows.forEach((row, i) => {
		if (exclude.has(i)) return;
		const x = Number(row[xCol]);
		const y = Number(row[yCol]);
		if (!Number.isNaN(x)) xs.push(x);
		if (!Number.isNaN(y)) ys.push(y);
	});
	const bx = iqrBounds(xs);
	const by = iqrBounds(ys);
	const out: { index: number; reason: string }[] = [];
	const seen = new Set<number>();
	rows.forEach((row, i) => {
		if (exclude.has(i)) return;
		const x = Number(row[xCol]);
		const y = Number(row[yCol]);
		if (Number.isNaN(x) || Number.isNaN(y)) return;
		const reasons: string[] = [];
		if (bx && (x < bx.low || x > bx.high)) reasons.push(`${xCol} unusual`);
		if (by && (y < by.low || y > by.high)) reasons.push(`${yCol} unusual`);
		if (reasons.length && !seen.has(i)) {
			seen.add(i);
			out.push({ index: i, reason: reasons.join("; ") });
		}
	});
	return out;
}

async function downloadChartAsPng(
	svgEl: SVGElement | null,
	filename: string,
): Promise<void> {
	if (!svgEl) return;
	const rect = svgEl.getBoundingClientRect();
	const w = Math.max(1, Math.round(rect.width));
	const h = Math.max(1, Math.round(rect.height));
	const clone = svgEl.cloneNode(true) as SVGElement;
	clone.setAttribute("width", String(w));
	clone.setAttribute("height", String(h));
	clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
	const xml = new XMLSerializer().serializeToString(clone);
	const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;

	await new Promise<void>((resolve, reject) => {
		const img = new Image();
		img.onload = () => {
			try {
				const scale = 2;
				const canvas = document.createElement("canvas");
				canvas.width = w * scale;
				canvas.height = h * scale;
				const ctx = canvas.getContext("2d");
				if (!ctx) {
					reject(new Error("Canvas not supported"));
					return;
				}
				ctx.scale(scale, scale);
				ctx.fillStyle = "#ffffff";
				ctx.fillRect(0, 0, w, h);
				ctx.drawImage(img, 0, 0, w, h);
				const a = document.createElement("a");
				a.download = filename.endsWith(".png") ? filename : `${filename}.png`;
				a.href = canvas.toDataURL("image/png");
				a.click();
				resolve();
			} catch (e) {
				reject(e);
			}
		};
		img.onerror = () => reject(new Error("Failed to render chart image"));
		img.src = url;
	});
}

// ── Data helpers ───────────────────────────────────────────────────────────────

function aggregateRows(
	rows: Record<string, unknown>[],
	xCol: string,
	yCol: string | null,
	agg: Aggregation,
	excludeRows: Set<number>,
): { x: string; y: number }[] {
	const groups = new Map<string, unknown[]>();

	rows.forEach((row, i) => {
		if (excludeRows.has(i)) return;
		const key = String(row[xCol] ?? "(empty)");
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key)!.push(row[yCol ?? ""] ?? null);
	});

	const result: { x: string; y: number }[] = [];
	for (const [key, vals] of groups) {
		let y = 0;
		if (agg === "count") {
			y = vals.length;
		} else {
			const nums = vals.map(Number).filter((v) => !isNaN(v));
			if (nums.length === 0) {
				y = 0;
			} else if (agg === "sum") {
				y = nums.reduce((a, b) => a + b, 0);
			} else if (agg === "avg") {
				y = nums.reduce((a, b) => a + b, 0) / nums.length;
			} else if (agg === "min") {
				y = Math.min(...nums);
			} else if (agg === "max") {
				y = Math.max(...nums);
			} else if (agg === "stddev") {
				const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
				y = Math.sqrt(
					nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length,
				);
			}
		}
		result.push({ x: key, y: parseFloat(y.toFixed(4)) });
	}

	result.sort((a, b) => {
		const na = Number(a.x),
			nb = Number(b.x);
		if (!isNaN(na) && !isNaN(nb)) return na - nb;
		return a.x.localeCompare(b.x);
	});

	return result;
}

function scatterRows(
	rows: Record<string, unknown>[],
	xCol: string,
	yCol: string,
	limit: number,
	excludeRows: Set<number>,
): { x: number; y: number; _rowIdx: number }[] {
	const pts: { x: number; y: number; _rowIdx: number }[] = [];
	for (let i = 0; i < rows.length; i++) {
		if (excludeRows.has(i)) continue;
		const x = Number(rows[i][xCol]);
		const y = Number(rows[i][yCol]);
		if (!isNaN(x) && !isNaN(y)) pts.push({ x, y, _rowIdx: i });
		if (pts.length >= limit) break;
	}
	return pts;
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function TypeBadge({ type }: { type: BadgeType }) {
	return (
		<span
			className={`text-[10px] font-medium leading-none px-1.5 py-0.5 rounded border shrink-0 ${BADGE_STYLES[type]}`}
		>
			{type}
		</span>
	);
}

interface DropdownProps {
	label: string;
	value: string;
	options: DropdownOption[];
	onChange: (v: string) => void;
	disabled?: boolean;
}

function Dropdown({ label, value, options, onChange, disabled }: DropdownProps) {
	const [open, setOpen] = useState(false);
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const handler = (e: MouseEvent) => {
			if (ref.current && !ref.current.contains(e.target as Node))
				setOpen(false);
		};
		document.addEventListener("mousedown", handler);
		return () => document.removeEventListener("mousedown", handler);
	}, [open]);

	const selected = options.find((o) => o.value === value);

	return (
		<div className="flex flex-col gap-1" ref={ref}>
			<label className="text-xs font-medium text-slate-500 uppercase tracking-wide">
				{label}
			</label>
			<div className="relative">
				<button
					type="button"
					onClick={() => !disabled && setOpen(!open)}
					disabled={disabled}
					className="w-full flex items-center justify-between gap-2 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
				>
					<span className="flex items-center gap-2 truncate min-w-0">
						{selected ? (
							<>
								<span className="truncate">{selected.label}</span>
								{selected.badge && <TypeBadge type={selected.badge} />}
							</>
						) : (
							<span className="text-slate-400">— select column —</span>
						)}
					</span>
					<ChevronDown
						size={14}
						className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
					/>
				</button>
				{open && (
					<div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
						{options.map((opt) => (
							<button
								key={opt.value}
								type="button"
								onClick={() => {
									onChange(opt.value);
									setOpen(false);
								}}
								className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left transition-colors ${
									opt.value === value
										? "bg-blue-50 text-blue-700"
										: "text-slate-700 hover:bg-slate-50"
								}`}
							>
								<span className="truncate flex-1 min-w-0">{opt.label}</span>
								{opt.badge && <TypeBadge type={opt.badge} />}
								{opt.value === value && (
									<Check size={14} className="shrink-0 text-blue-600" />
								)}
							</button>
						))}
					</div>
				)}
			</div>
		</div>
	);
}

// ── Chart ──────────────────────────────────────────────────────────────────────

const TOOLTIP_STYLE = {
	contentStyle: {
		borderRadius: 8,
		border: "1px solid #e2e8f0",
		fontSize: 12,
	},
	labelStyle: { fontWeight: 600 },
};

function buildYAxisLabel(agg: Aggregation, yCol: string): string {
	if (agg === "count") return "Count";
	if (agg === "stddev") return `Std Dev of ${yCol}`;
	const prefix = agg.charAt(0).toUpperCase() + agg.slice(1);
	return `${prefix} of ${yCol}`;
}

interface ChartRendererProps {
	chartType: ChartType;
	data: { x: string; y: number }[];
	scatterData: { x: number; y: number; _rowIdx: number }[];
	xCol: string;
	yCol: string;
	xLabel: string;
	yLabel: string;
	outlierXValues: Set<string>;
	scatterOutlierData: { x: number; y: number }[];
	isXDate: boolean;
}

function ChartRenderer({
	chartType,
	data,
	scatterData,
	xCol,
	yCol,
	xLabel,
	yLabel,
	outlierXValues,
	scatterOutlierData,
	isXDate,
}: ChartRendererProps) {
	const isEmpty =
		chartType === "scatter" ? scatterData.length === 0 : data.length === 0;

	if (isEmpty) {
		return (
			<div className="flex items-center justify-center h-full text-slate-400 text-sm">
				Configure the chart options to see a preview.
			</div>
		);
	}

	const tickFormatter = (v: string) => {
		if (isXDate) {
			const d = new Date(v);
			if (!isNaN(d.getTime())) {
				return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`;
			}
		}
		return String(v).length > 12 ? `${String(v).slice(0, 12)}…` : v;
	};

	const xAxisLabel = xLabel
		? {
				value: xLabel,
				position: "insideBottom" as const,
				offset: -45,
				fontSize: 12,
				fill: "#64748b",
			}
		: undefined;
	const yAxisLabel = yLabel
		? {
				value: yLabel,
				angle: -90,
				position: "insideLeft" as const,
				offset: 4,
				fontSize: 12,
				fill: "#64748b",
				style: { textAnchor: "middle" as const },
			}
		: undefined;

	/* eslint-disable @typescript-eslint/no-explicit-any */
	const outlierDot = (props: any) => {
		const { cx, cy, payload, key } = props;
		if (!outlierXValues.has(payload?.x)) return <circle key={key} r={0} />;
		return (
			<circle
				key={key}
				cx={cx}
				cy={cy}
				r={6}
				fill="none"
				stroke="#eab308"
				strokeWidth={2}
			/>
		);
	};
	/* eslint-enable @typescript-eslint/no-explicit-any */

	if (chartType === "bar") {
		return (
			<ResponsiveContainer width="100%" height="100%">
				<BarChart
					data={data}
					margin={{ top: 10, right: 20, bottom: 200, left: 40 }}
				>
					<CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
					<XAxis
						dataKey="x"
						tick={{ fontSize: 11 }}
						angle={-35}
						textAnchor="end"
						tickFormatter={tickFormatter}
						label={xAxisLabel}
						tickMargin={8}
					/>
					<YAxis tick={{ fontSize: 11 }} label={yAxisLabel} />
					<Tooltip {...TOOLTIP_STYLE} />
					<Bar dataKey="y" name={yCol} fill="#3b82f6" radius={[4, 4, 0, 0]}>
						{data.map((entry, i) => (
							<Cell
								key={i}
								fill={CHART_COLORS[i % CHART_COLORS.length]}
								stroke={
									outlierXValues.has(entry.x) ? "#eab308" : "transparent"
								}
								strokeWidth={outlierXValues.has(entry.x) ? 2 : 0}
								strokeDasharray={
									outlierXValues.has(entry.x) ? "4 2" : undefined
								}
							/>
						))}
					</Bar>
				</BarChart>
			</ResponsiveContainer>
		);
	}

	if (chartType === "line") {
		return (
			<ResponsiveContainer width="100%" height="100%">
				<LineChart
					data={data}
					margin={{ top: 10, right: 20, bottom: 200, left: 40 }}
				>
					<CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
					<XAxis
						dataKey="x"
						tick={{ fontSize: 11 }}
						angle={-35}
						textAnchor="end"
						tickFormatter={tickFormatter}
						label={xAxisLabel}
						tickMargin={8}
					/>
					<YAxis tick={{ fontSize: 11 }} label={yAxisLabel} />
					<Tooltip {...TOOLTIP_STYLE} />
					<Legend wrapperStyle={{ paddingTop: 60 }} />
					<Line
						type="monotone"
						dataKey="y"
						name={yCol}
						stroke="#3b82f6"
						strokeWidth={2}
						dot={outlierXValues.size > 0 ? outlierDot : false}
						activeDot={{ r: 4 }}
					/>
				</LineChart>
			</ResponsiveContainer>
		);
	}

	if (chartType === "area") {
		return (
			<ResponsiveContainer width="100%" height="100%">
				<AreaChart
					data={data}
					margin={{ top: 10, right: 20, bottom: 200, left: 40 }}
				>
					<defs>
						<linearGradient
							id="areaGradAnalytics"
							x1="0"
							y1="0"
							x2="0"
							y2="1"
						>
							<stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
							<stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
						</linearGradient>
					</defs>
					<CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
					<XAxis
						dataKey="x"
						tick={{ fontSize: 11 }}
						angle={-35}
						textAnchor="end"
						tickFormatter={tickFormatter}
						label={xAxisLabel}
						tickMargin={8}
					/>
					<YAxis tick={{ fontSize: 11 }} label={yAxisLabel} />
					<Tooltip {...TOOLTIP_STYLE} />
					<Legend wrapperStyle={{ paddingTop: 60 }} />
					<Area
						type="monotone"
						dataKey="y"
						name={yCol}
						stroke="#3b82f6"
						strokeWidth={2}
						fill="url(#areaGradAnalytics)"
						dot={outlierXValues.size > 0 ? outlierDot : false}
					/>
				</AreaChart>
			</ResponsiveContainer>
		);
	}

	if (chartType === "pie") {
		return (
			<ResponsiveContainer width="100%" height="100%">
				<PieChart margin={{ top: 10, right: 20, bottom: 20, left: 20 }}>
					<Pie
						data={data}
						dataKey="y"
						nameKey="x"
						cx="50%"
						cy="50%"
						outerRadius="70%"
						label={({ x: name, percent }) =>
							`${String(name).slice(0, 14)} (${(percent * 100).toFixed(1)}%)`
						}
						labelLine={false}
					>
						{data.map((entry, i) => (
							<Cell
								key={i}
								fill={CHART_COLORS[i % CHART_COLORS.length]}
								stroke={
									outlierXValues.has(entry.x) ? "#eab308" : "transparent"
								}
								strokeWidth={outlierXValues.has(entry.x) ? 3 : 0}
							/>
						))}
					</Pie>
					<Tooltip {...TOOLTIP_STYLE} formatter={(v, n) => [v, n]} />
				</PieChart>
			</ResponsiveContainer>
		);
	}

	if (chartType === "scatter") {
		return (
			<ResponsiveContainer width="100%" height="100%">
				<ScatterChart
					margin={{ top: 10, right: 20, bottom: 160, left: 40 }}
				>
					<CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
					<XAxis
						type="number"
						dataKey="x"
						name={xCol}
						tick={{ fontSize: 11 }}
						label={xAxisLabel}
						tickMargin={8}
					/>
					<YAxis
						type="number"
						dataKey="y"
						name={yCol}
						tick={{ fontSize: 11 }}
						label={yAxisLabel}
					/>
					<Tooltip {...TOOLTIP_STYLE} cursor={{ strokeDasharray: "3 3" }} />
					<Scatter data={scatterData} fill="#3b82f6" opacity={0.6} />
					{scatterOutlierData.length > 0 && (
						<Scatter
							data={scatterOutlierData}
							fill="transparent"
							legendType="none"
							/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
							shape={(props: any) => (
								<circle
									cx={props.cx}
									cy={props.cy}
									r={8}
									fill="none"
									stroke="#eab308"
									strokeWidth={2}
								/>
							)}
						/>
					)}
				</ScatterChart>
			</ResponsiveContainer>
		);
	}

	return null;
}

// ── Help Modal ─────────────────────────────────────────────────────────────────

const AGG_CARDS: {
	name: string;
	color: string;
	desc: string;
	detail: string;
	useCase: string;
}[] = [
	{
		name: "Count",
		color: "text-blue-600",
		desc: "Counts how many rows fall into each group.",
		detail:
			"Each X-axis bucket shows the number of rows that share that value. No numeric Y column is needed.",
		useCase: "How many orders came from each region?",
	},
	{
		name: "Sum",
		color: "text-emerald-600",
		desc: "Adds up all numeric values in a group into one total.",
		detail:
			"For each X-axis bucket, the Y values of every row in that group are added together into a single bar, point, or slice.",
		useCase: "Total revenue per product category",
	},
	{
		name: "Average",
		color: "text-violet-600",
		desc: "Calculates the arithmetic mean of values in each group.",
		detail:
			"The sum of all Y values in the bucket is divided by the number of rows, producing the typical value for that group.",
		useCase: "Average test score per class",
	},
	{
		name: "Min",
		color: "text-amber-600",
		desc: "Finds the smallest value in each group.",
		detail:
			"Out of all Y values that belong to a bucket, only the lowest one is kept and displayed.",
		useCase: "Cheapest item in each department",
	},
	{
		name: "Max",
		color: "text-rose-600",
		desc: "Finds the largest value in each group.",
		detail:
			"Out of all Y values that belong to a bucket, only the highest one is kept and displayed.",
		useCase: "Peak temperature per month",
	},
	{
		name: "Std Dev",
		color: "text-cyan-600",
		desc: "Measures how spread out values are within each group.",
		detail:
			"Computes the population standard deviation of all Y values in the bucket. A low value means data points are clustered near the mean; a high value means they are spread out.",
		useCase: "Consistency of delivery times per warehouse",
	},
];

function HelpModal({ onClose }: { onClose: () => void }) {
	const backdropRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const handleKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") onClose();
		};
		document.addEventListener("keydown", handleKey);
		return () => document.removeEventListener("keydown", handleKey);
	}, [onClose]);

	return (
		<div
			ref={backdropRef}
			onClick={(e) => {
				if (e.target === backdropRef.current) onClose();
			}}
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
		>
			<div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-xl w-full mx-4 max-h-[85vh] overflow-y-auto">
				<div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white rounded-t-2xl z-10">
					<h2 className="text-base font-semibold text-slate-800">
						How to use Analytics
					</h2>
					<button
						type="button"
						onClick={onClose}
						className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
					>
						<X size={18} />
					</button>
				</div>

				<div className="px-5 py-5 text-sm text-slate-700 space-y-6 leading-relaxed">
					{/* Creating a chart */}
					<section>
						<h3 className="font-semibold text-slate-800 mb-2">
							Creating a chart
						</h3>
						<ol className="list-decimal list-inside space-y-1.5 text-slate-600">
							<li>
								<strong className="text-slate-700">Chart type</strong> picks the
								visual: categories use bar, line, area, or pie; scatter needs two
								numeric axes.
							</li>
							<li>
								<strong className="text-slate-700">X axis</strong> is the
								grouping dimension: each distinct value becomes one bar, slice,
								or point along the horizontal axis.
							</li>
							<li>
								<strong className="text-slate-700">Y axis</strong> is what you
								measure: row count, or an aggregation of a numeric column within
								each X group.
							</li>
						</ol>
					</section>

					{/* Aggregation functions */}
					<section>
						<h3 className="font-semibold text-slate-800 mb-2">
							Aggregation functions
						</h3>
						<p className="text-slate-500 text-xs mb-3">
							When multiple rows share the same X value, an aggregation reduces
							them to a single data point on the chart.
						</p>
						<div className="space-y-2">
							{AGG_CARDS.map((card) => (
								<div
									key={card.name}
									className="rounded-lg border border-slate-100 bg-slate-50/60 px-3.5 py-2.5"
								>
									<p>
										<strong className={card.color}>{card.name}</strong>
										{" — "}
										{card.desc}
									</p>
									<p className="text-xs text-slate-500 mt-0.5">
										{card.detail}
									</p>
									<p className="text-xs italic text-slate-400 mt-1">
										Example: "{card.useCase}"
									</p>
								</div>
							))}
						</div>
					</section>

					{/* Column types */}
					<section>
						<h3 className="font-semibold text-slate-800 mb-2">Column types</h3>
						<p className="text-slate-600 mb-2">
							Columns are automatically classified by type. Primary keys, foreign
							keys, and ID-like columns are hidden from the axis selectors.
						</p>
						<div className="grid grid-cols-2 gap-2">
							{(
								[
									["num", "Integers and decimals"],
									["text", "Text and categories"],
									["date", "Dates and timestamps"],
									["geo", "Geographic coordinates"],
								] as const
							).map(([badge, desc]) => (
								<div
									key={badge}
									className="flex items-center gap-2 rounded-md border border-slate-100 bg-slate-50/60 px-3 py-2"
								>
									<TypeBadge type={badge} />
									<span className="text-xs text-slate-600">{desc}</span>
								</div>
							))}
						</div>
					</section>

					{/* Outlier detection */}
					<section>
						<h3 className="font-semibold text-slate-800 mb-2">
							Outlier detection
						</h3>
						<p className="text-slate-600">
							The outlier panel uses a simple IQR rule (values beyond 1.5x the
							interquartile range) on the scan column. Detected outliers are
							highlighted on the chart with a yellow ring. You can exclude them
							individually using checkboxes, or all at once with the bulk action
							buttons.
						</p>
					</section>
				</div>
			</div>
		</div>
	);
}

// ── Main Analytics ─────────────────────────────────────────────────────────────

const CHART_TYPES: {
	type: ChartType;
	label: string;
	Icon: typeof BarChart2;
}[] = [
	{ type: "bar", label: "Bar", Icon: BarChart2 },
	{ type: "line", label: "Line", Icon: TrendingUp },
	{ type: "area", label: "Area", Icon: Layers },
	{ type: "pie", label: "Pie", Icon: PieIcon },
	{ type: "scatter", label: "Scatter", Icon: Crosshair },
];

export default function Analytics() {
	const { activeTable } = useActiveTable();

	const [chartType, setChartType] = useState<ChartType>("bar");
	const [xCol, setXCol] = useState("");
	const [yCol, setYCol] = useState("");
	const [aggregation, setAggregation] = useState<Aggregation>("count");
	const [helpOpen, setHelpOpen] = useState(false);
	const [outlierScanCol, setOutlierScanCol] = useState("");
	const [excludedRows, setExcludedRows] = useState<Set<number>>(
		() => new Set(),
	);
	const [exportBusy, setExportBusy] = useState(false);

	const chartWrapRef = useRef<HTMLDivElement>(null);

	const classified = useMemo(
		() => classifyColumns(activeTable),
		[activeTable],
	);

	const allNumericLike = useMemo(
		() => [...classified.numeric, ...classified.geo],
		[classified.numeric, classified.geo],
	);

	// ── Dropdown options ────────────────────────────────────────────────────

	const xColOptions = useMemo((): DropdownOption[] => {
		if (chartType === "scatter") {
			return [
				{ value: "", label: "— select column —" },
				...classified.numeric.map((c) => ({
					value: c,
					label: c,
					badge: "num" as const,
				})),
				...classified.geo.map((c) => ({
					value: c,
					label: c,
					badge: "geo" as const,
				})),
			];
		}
		return [
			{ value: "", label: "— select column —" },
			...classified.categorical.map((c) => ({
				value: c,
				label: c,
				badge: "text" as const,
			})),
			...classified.date.map((c) => ({
				value: c,
				label: c,
				badge: "date" as const,
			})),
			...classified.numeric.map((c) => ({
				value: c,
				label: c,
				badge: "num" as const,
			})),
			...classified.geo.map((c) => ({
				value: c,
				label: c,
				badge: "geo" as const,
			})),
		];
	}, [chartType, classified]);

	const yColOptions = useMemo((): DropdownOption[] => {
		if (chartType === "scatter") {
			return [
				{ value: "", label: "— select column —" },
				...classified.numeric.map((c) => ({
					value: c,
					label: c,
					badge: "num" as const,
				})),
				...classified.geo.map((c) => ({
					value: c,
					label: c,
					badge: "geo" as const,
				})),
			];
		}
		return [
			{ value: "__count__", label: "Count (rows)" },
			...classified.numeric.map((c) => ({
				value: c,
				label: c,
				badge: "num" as const,
			})),
		];
	}, [chartType, classified]);

	const aggOptions: DropdownOption[] = [
		{ value: "count", label: "Count" },
		{ value: "sum", label: "Sum" },
		{ value: "avg", label: "Average" },
		{ value: "min", label: "Min" },
		{ value: "max", label: "Max" },
		{ value: "stddev", label: "Std Dev" },
	];

	const effectiveYCol = yCol === "__count__" ? null : yCol;
	const effectiveAgg: Aggregation =
		yCol === "__count__" ? "count" : aggregation;
	const isScatter = chartType === "scatter";

	// ── Outliers ────────────────────────────────────────────────────────────

	const outlierColEffective = useMemo(() => {
		if (outlierScanCol) return outlierScanCol;
		if (isScatter && yCol && yCol !== "__count__") return yCol;
		if (!isScatter && effectiveYCol) return effectiveYCol;
		return allNumericLike[0] ?? "";
	}, [outlierScanCol, isScatter, yCol, effectiveYCol, allNumericLike]);

	const suggestedOutliers = useMemo(() => {
		if (!outlierColEffective) return [] as { index: number; detail: string }[];
		if (isScatter && xCol && yCol && yCol !== "__count__") {
			return scatterOutlierIndices(
				activeTable.rows,
				xCol,
				yCol,
				excludedRows,
			).map(({ index, reason }) => ({ index, detail: reason }));
		}
		return rowOutlierIndicesForColumn(
			activeTable.rows,
			outlierColEffective,
			excludedRows,
		).map(({ index, value }) => ({
			index,
			detail: `${outlierColEffective} = ${value}`,
		}));
	}, [
		activeTable.rows,
		outlierColEffective,
		isScatter,
		xCol,
		yCol,
		excludedRows,
	]);

	// ── Chart data ──────────────────────────────────────────────────────────

	const chartData = useMemo(() => {
		if (!xCol || chartType === "scatter") return [];
		return aggregateRows(
			activeTable.rows,
			xCol,
			effectiveYCol,
			effectiveAgg,
			excludedRows,
		);
	}, [activeTable.rows, xCol, effectiveYCol, effectiveAgg, chartType, excludedRows]);

	const scatterData = useMemo(() => {
		if (chartType !== "scatter" || !xCol || !yCol || yCol === "__count__")
			return [];
		return scatterRows(activeTable.rows, xCol, yCol, 2000, excludedRows);
	}, [activeTable.rows, xCol, yCol, chartType, excludedRows]);

	const outlierXValuesFromDetector = useMemo(() => {
		if (chartType === "scatter" || suggestedOutliers.length === 0)
			return new Set<string>();
		return new Set(
			suggestedOutliers.map(({ index }) =>
				String(activeTable.rows[index][xCol] ?? "(empty)"),
			),
		);
	}, [chartType, suggestedOutliers, activeTable.rows, xCol]);

	const scatterOutlierData = useMemo(() => {
		if (chartType !== "scatter" || !xCol || !yCol || yCol === "__count__")
			return [];
		return suggestedOutliers.flatMap(({ index }) => {
			const row = activeTable.rows[index];
			const x = Number(row[xCol]);
			const y = Number(row[yCol]);
			return !isNaN(x) && !isNaN(y) ? [{ x, y, _rowIdx: index }] : [];
		});
	}, [chartType, xCol, yCol, activeTable.rows, suggestedOutliers]);

	// ── Actions ─────────────────────────────────────────────────────────────

	const toggleExcludeRow = useCallback((i: number) => {
		setExcludedRows((prev) => {
			const next = new Set(prev);
			if (next.has(i)) next.delete(i);
			else next.add(i);
			return next;
		});
	}, []);

	const excludeAllSuggested = useCallback(() => {
		setExcludedRows((prev) => {
			const next = new Set(prev);
			for (const o of suggestedOutliers) next.add(o.index);
			return next;
		});
	}, [suggestedOutliers]);

	const clearExclusions = useCallback(() => {
		setExcludedRows(new Set());
	}, []);

	const canExportChart =
		(isScatter && xCol && yCol && yCol !== "__count__" && scatterData.length > 0) ||
		(!isScatter && xCol && chartData.length > 0);

	const handleDownloadPng = useCallback(async () => {
		const svg = chartWrapRef.current?.querySelector("svg");
		if (!svg) return;
		setExportBusy(true);
		try {
			const safeName =
				activeTable.name.replace(/[^\w\-]+/g, "_").slice(0, 80) || "chart";
			await downloadChartAsPng(svg, `${safeName}-chart.png`);
		} finally {
			setExportBusy(false);
		}
	}, [activeTable.name]);

	const outlierScanOptions = useMemo(
		(): DropdownOption[] => [
			{ value: "", label: "— auto (Y column) —" },
			...classified.numeric.map((c) => ({
				value: c,
				label: c,
				badge: "num" as const,
			})),
			...classified.geo.map((c) => ({
				value: c,
				label: c,
				badge: "geo" as const,
			})),
		],
		[classified.numeric, classified.geo],
	);

	const isXDate = classified.date.includes(xCol);
	const xLabel = xCol || "";
	const yLabel = isScatter
		? yCol || ""
		: buildYAxisLabel(effectiveAgg, effectiveYCol ?? "rows");
	const displayYCol = isScatter ? yCol : yCol === "__count__" ? "Count" : yCol;

	if (!activeTable) {
		return (
			<div className="flex items-center justify-center h-full text-slate-400 text-sm bg-white">
				Select a table tab
			</div>
		);
	}

	return (
		<div className="flex h-full overflow-hidden">
			{helpOpen && <HelpModal onClose={() => setHelpOpen(false)} />}

			{/* ── Controls panel ─────────────────────────────────────────── */}
			<div className="w-72 shrink-0 bg-white border-r border-slate-200 overflow-y-auto p-4 flex flex-col gap-4">
				{/* Header */}
				<div className="flex items-center justify-between">
					<h2 className="text-sm font-semibold text-slate-700">Analytics</h2>
					<button
						type="button"
						onClick={() => setHelpOpen(true)}
						title="How to use Analytics"
						className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
					>
						<HelpCircle size={16} />
					</button>
				</div>

				{/* Chart type */}
				<div>
					<p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">
						Chart type
					</p>
					<div className="grid grid-cols-5 gap-1">
						{CHART_TYPES.map(({ type, label, Icon }) => (
							<button
								key={type}
								type="button"
								onClick={() => setChartType(type)}
								title={label}
								className={`flex flex-col items-center gap-1 p-2 rounded-lg transition-colors text-xs ${
									chartType === type
										? "bg-blue-600 text-white"
										: "bg-slate-100 text-slate-600 hover:bg-slate-200"
								}`}
							>
								<Icon size={16} />
								<span className="leading-none">{label}</span>
							</button>
						))}
					</div>
				</div>

				{/* Axis selectors */}
				<Dropdown
					label={isScatter ? "X axis (numeric)" : "X axis / category"}
					value={xCol}
					options={xColOptions}
					onChange={setXCol}
				/>

				{isScatter ? (
					<Dropdown
						label="Y axis (numeric)"
						value={yCol}
						options={yColOptions}
						onChange={setYCol}
					/>
				) : (
					<Dropdown
						label="Y axis / value"
						value={yCol || "__count__"}
						options={yColOptions}
						onChange={(v) =>
							setYCol(v === "__count__" ? "__count__" : v)
						}
					/>
				)}

				{!isScatter && yCol && yCol !== "__count__" && (
					<Dropdown
						label="Aggregation"
						value={aggregation}
						options={aggOptions}
						onChange={(v) => setAggregation(v as Aggregation)}
					/>
				)}

				{/* ── Outliers ────────────────────────────────────────────── */}
				{suggestedOutliers.length === 0 ? (
					<div className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3 space-y-2">
						<div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
							<Check size={14} />
							No outliers found
						</div>
						<Dropdown
							label="Scan column"
							value={outlierScanCol}
							options={outlierScanOptions}
							onChange={setOutlierScanCol}
							disabled={allNumericLike.length === 0}
						/>
					</div>
				) : (
					<div className="rounded-lg border border-amber-100 bg-amber-50/40 p-3 space-y-2">
						<div className="flex items-center justify-between">
							<div className="flex items-center gap-2 text-xs font-semibold text-amber-900 uppercase tracking-wide">
								<AlertTriangle size={14} />
								Outliers
							</div>
							<span className="text-[11px] text-amber-800 tabular-nums">
								{suggestedOutliers.length} detected
							</span>
						</div>

						<Dropdown
							label="Scan column"
							value={outlierScanCol}
							options={outlierScanOptions}
							onChange={setOutlierScanCol}
							disabled={allNumericLike.length === 0}
						/>

						<div className="flex gap-1.5">
							<button
								type="button"
								onClick={excludeAllSuggested}
								className="flex-1 text-[11px] px-2 py-1.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 hover:bg-amber-200 disabled:opacity-50 transition-colors"
							>
								Exclude all ({suggestedOutliers.length})
							</button>
							<button
								type="button"
								onClick={clearExclusions}
								disabled={excludedRows.size === 0}
								className="flex-1 text-[11px] px-2 py-1.5 rounded-md bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 inline-flex items-center justify-center gap-1 disabled:opacity-50 transition-colors"
							>
								<RotateCcw size={11} />
								Restore ({excludedRows.size})
							</button>
						</div>

						<div className="max-h-44 overflow-y-auto rounded-md border border-amber-100/80 bg-white/80">
							{suggestedOutliers.slice(0, 50).map(({ index, detail }) => {
								const excluded = excludedRows.has(index);
								return (
									<label
										key={index}
										className={`flex items-center gap-2 px-2 py-1.5 text-[11px] cursor-pointer hover:bg-amber-50/60 border-b border-amber-50 last:border-b-0 ${
											excluded ? "opacity-50" : ""
										}`}
									>
										<input
											type="checkbox"
											checked={excluded}
											onChange={() => toggleExcludeRow(index)}
											className="rounded border-amber-300 text-amber-600 focus:ring-amber-400 h-3 w-3"
										/>
										<span className="font-mono text-slate-600 shrink-0">
											Row {index + 1}
										</span>
										<span className="text-slate-400 truncate">{detail}</span>
									</label>
								);
							})}
							{suggestedOutliers.length > 50 && (
								<p className="text-[10px] text-slate-400 px-2 py-1.5">
									...and {suggestedOutliers.length - 50} more
								</p>
							)}
						</div>
					</div>
				)}

				{/* Status footer */}
				<div className="mt-auto pt-2 border-t border-slate-100">
					<p className="text-xs text-slate-400">
						{isScatter
							? `${scatterData.length.toLocaleString()} points (after exclusions)`
							: `${chartData.length} categories · ${(activeTable.rows.length - excludedRows.size).toLocaleString()} of ${activeTable.rows.length.toLocaleString()} rows used`}
					</p>
				</div>
			</div>

			{/* ── Chart area ─────────────────────────────────────────────── */}
			<div className="flex-1 p-6 bg-slate-50 overflow-hidden flex flex-col min-h-0">
				<div className="flex items-center justify-end gap-2 mb-2 shrink-0">
					<button
						type="button"
						onClick={handleDownloadPng}
						disabled={exportBusy || !canExportChart}
						title={
							!canExportChart
								? "Configure axes until a chart appears"
								: undefined
						}
						className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
					>
						<Download size={14} />
						{exportBusy ? "Exporting…" : "Download chart as PNG"}
					</button>
				</div>
				<div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex-1 min-h-0 p-6 flex flex-col">
					<div ref={chartWrapRef} className="flex-1 min-h-[280px] w-full">
						<ChartRenderer
							chartType={chartType}
							data={chartData}
							scatterData={scatterData}
							xCol={xCol}
							yCol={displayYCol}
							xLabel={xLabel}
							yLabel={yLabel}
							outlierXValues={outlierXValuesFromDetector}
							scatterOutlierData={scatterOutlierData}
							isXDate={isXDate}
						/>
					</div>
				</div>
			</div>
		</div>
	);
}
