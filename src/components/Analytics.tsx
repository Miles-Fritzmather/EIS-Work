import { useCallback, useMemo, useRef, useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  BarChart2,
  TrendingUp,
  PieChart as PieIcon,
  Layers,
  Crosshair,
  Download,
  ChevronDown,
  ChevronRight,
  Link2,
  Database,
  AlertTriangle,
  Ban,
  RotateCcw,
} from 'lucide-react';
import type { DataSource, SqlMeta } from '../types';

// ── Types ──────────────────────────────────────────────────────────────────────

type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'scatter';
type Aggregation = 'count' | 'sum' | 'avg' | 'min' | 'max';
type RowFlag = 'erroneous' | 'mistyped';

const CHART_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
  '#06b6d4', '#f97316', '#ec4899', '#84cc16', '#6366f1',
];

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
  const nums: number[] = [];
  const indexByPos: number[] = [];
  rows.forEach((row, i) => {
    if (exclude.has(i)) return;
    const n = Number(row[col]);
    if (!Number.isNaN(n)) {
      nums.push(n);
      indexByPos.push(i);
    }
  });
  const bounds = iqrBounds(nums);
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
      out.push({ index: i, reason: reasons.join('; ') });
    }
  });
  return out;
}

async function downloadChartAsPng(svgEl: SVGElement | null, filename: string): Promise<void> {
  if (!svgEl) return;
  const rect = svgEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const clone = svgEl.cloneNode(true) as SVGElement;
  clone.setAttribute('width', String(w));
  clone.setAttribute('height', String(h));
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const xml = new XMLSerializer().serializeToString(clone);
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;

  await new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = w * scale;
        canvas.height = h * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported'));
          return;
        }
        ctx.scale(scale, scale);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const a = document.createElement('a');
        a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
        a.href = canvas.toDataURL('image/png');
        a.click();
        resolve();
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error('Failed to render chart image'));
    img.src = url;
  });
}

// ── Data helpers ───────────────────────────────────────────────────────────────

function aggregateRows(
  rows: Record<string, unknown>[],
  xCol: string,
  yCol: string | null,
  agg: Aggregation,
  limit: number,
  excludeRows: Set<number>,
): { x: string; y: number }[] {
  const groups = new Map<string, unknown[]>();

  rows.forEach((row, i) => {
    if (excludeRows.has(i)) return;
    const key = String(row[xCol] ?? '(empty)');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row[yCol ?? ''] ?? null);
  });

  const result: { x: string; y: number }[] = [];
  for (const [key, vals] of groups) {
    let y = 0;
    if (agg === 'count') {
      y = vals.length;
    } else {
      const nums = vals.map(Number).filter((v) => !isNaN(v));
      if (nums.length === 0) { y = 0; }
      else if (agg === 'sum') { y = nums.reduce((a, b) => a + b, 0); }
      else if (agg === 'avg') { y = nums.reduce((a, b) => a + b, 0) / nums.length; }
      else if (agg === 'min') { y = Math.min(...nums); }
      else { y = Math.max(...nums); }
    }
    result.push({ x: key, y: parseFloat(y.toFixed(4)) });
  }

  result.sort((a, b) => {
    const na = Number(a.x), nb = Number(b.x);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return a.x.localeCompare(b.x);
  });

  return result.slice(0, limit);
}

function scatterRows(
  rows: Record<string, unknown>[],
  xCol: string,
  yCol: string,
  limit: number,
  excludeRows: Set<number>,
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (excludeRows.has(i)) continue;
    const x = Number(rows[i][xCol]);
    const y = Number(rows[i][yCol]);
    if (!isNaN(x) && !isNaN(y)) pts.push({ x, y });
    if (pts.length >= limit) break;
  }
  return pts;
}

function numericColumns(source: DataSource): string[] {
  return source.columns.filter((col) => {
    const sample = source.rows.slice(0, 20).map((r) => r[col]);
    return sample.some((v) => v !== null && v !== undefined && !isNaN(Number(v)));
  });
}

// ── Sub-components ─────────────────────────────────────────────────────────────

interface SelectProps {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  disabled?: boolean;
}

function Select({ label, value, options, onChange, disabled }: SelectProps) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const TOOLTIP_STYLE = {
  contentStyle: { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 },
  labelStyle: { fontWeight: 600 },
};

interface ChartRendererProps {
  chartType: ChartType;
  data: { x: string; y: number }[];
  scatterData: { x: number; y: number }[];
  xCol: string;
  yCol: string;
}

function ChartRenderer({ chartType, data, scatterData, xCol, yCol }: ChartRendererProps) {
  const isEmpty = chartType === 'scatter' ? scatterData.length === 0 : data.length === 0;

  if (isEmpty) {
    return (
      <div className="flex items-center justify-center h-full text-slate-400 text-sm">
        Configure the chart options to see a preview.
      </div>
    );
  }

  const tickFormatter = (v: string) => (String(v).length > 12 ? String(v).slice(0, 12) + '…' : v);

  if (chartType === 'bar') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 20, bottom: 60, left: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="x" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" tickFormatter={tickFormatter} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Bar dataKey="y" name={yCol} fill="#3b82f6" radius={[4, 4, 0, 0]}>
            {data.map((_, i) => (
              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  if (chartType === 'line') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 20, bottom: 60, left: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="x" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" tickFormatter={tickFormatter} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Legend />
          <Line type="monotone" dataKey="y" name={yCol} stroke="#3b82f6" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  if (chartType === 'area') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 20, bottom: 60, left: 10 }}>
          <defs>
            <linearGradient id="areaGradAnalytics" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="x" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" tickFormatter={tickFormatter} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Legend />
          <Area type="monotone" dataKey="y" name={yCol} stroke="#3b82f6" strokeWidth={2} fill="url(#areaGradAnalytics)" />
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  if (chartType === 'pie') {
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
            {data.map((_, i) => (
              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip {...TOOLTIP_STYLE} formatter={(v, n) => [v, n]} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  if (chartType === 'scatter') {
    return (
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 10, right: 20, bottom: 20, left: 10 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis type="number" dataKey="x" name={xCol} tick={{ fontSize: 11 }} />
          <YAxis type="number" dataKey="y" name={yCol} tick={{ fontSize: 11 }} />
          <Tooltip {...TOOLTIP_STYLE} cursor={{ strokeDasharray: '3 3' }} />
          <Scatter data={scatterData} fill="#3b82f6" opacity={0.6} />
        </ScatterChart>
      </ResponsiveContainer>
    );
  }

  return null;
}

function SqlRelationshipsPanel({
  meta,
  tableName,
  siblingSources,
  onOpenSource,
}: {
  meta: SqlMeta;
  tableName: string;
  siblingSources: DataSource[];
  onOpenSource?: (id: string) => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 uppercase tracking-wide">
        <Database size={14} className="text-slate-500" />
        Relational context (SQLite)
      </div>
      <p className="text-xs text-slate-600 leading-relaxed">
        Table <span className="font-mono font-medium text-slate-800">{tableName}</span>
        {meta.foreignKeys.length > 0
          ? ' links to other tables via foreign keys. Values in the “from” column reference rows in the named table.'
          : ' has no foreign keys declared in the schema.'}
      </p>
      {meta.foreignKeys.length > 0 && (
        <ul className="text-xs space-y-1.5 max-h-32 overflow-y-auto">
          {meta.foreignKeys.map((fk, i) => (
            <li key={i} className="flex items-start gap-1.5 text-slate-700">
              <Link2 size={12} className="shrink-0 mt-0.5 text-blue-600" />
              <span>
                <span className="font-mono bg-white px-1 rounded border border-slate-100">{fk.fromColumn}</span>
                {' → '}
                <span className="font-mono">{fk.refTable}.{fk.refColumn}</span>
                {fk.composite ? ' (composite key)' : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {siblingSources.length > 0 && (
        <div className="pt-1 border-t border-slate-200">
          <p className="text-[11px] text-slate-500 mb-1.5">Other tables in this database (open a tab to chart it):</p>
          <div className="flex flex-wrap gap-1">
            {siblingSources.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={!onOpenSource}
                onClick={() => onOpenSource?.(s.id)}
                className="text-[11px] px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200 disabled:opacity-60 disabled:hover:bg-white"
              >
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function HowChartingWorks({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <div className="rounded-lg border border-blue-100 bg-blue-50/50 overflow-hidden">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-blue-900 hover:bg-blue-50/80"
      >
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        How graph creation works
      </button>
      {open && (
        <div className="px-3 pb-3 pt-0 text-xs text-blue-900/85 space-y-2 leading-relaxed">
          <ol className="list-decimal list-inside space-y-1.5">
            <li>
              <strong>Chart type</strong> picks the visual: categories use bar, line, area, or pie; scatter needs two numeric axes.
            </li>
            <li>
              <strong>X axis</strong> is the bucket: text or numbers are grouped by this column’s value (one bar or slice per distinct value).
            </li>
            <li>
              <strong>Y axis</strong> is what you measure: row count, or sum / average / min / max of a numeric column within each X bucket.
            </li>
            <li>
              <strong>Category limit</strong> trims to the first N buckets after sorting (useful for wide dimensions).
            </li>
          </ol>
          <p className="text-[11px] text-blue-800/80 border-t border-blue-100 pt-2">
            Rows excluded under “Possible outliers” are omitted from grouping and scatter points, so the chart reflects your cleaned subset.
          </p>
        </div>
      )}
    </div>
  );
}

// ── Main Analytics ─────────────────────────────────────────────────────────────

interface AnalyticsProps {
  source: DataSource;
  /** Other tables from the same SQLite file (same `sqlMeta.groupId`). */
  siblingSources?: DataSource[];
  onOpenSource?: (id: string) => void;
}

const CHART_TYPES: { type: ChartType; label: string; Icon: typeof BarChart2 }[] = [
  { type: 'bar', label: 'Bar', Icon: BarChart2 },
  { type: 'line', label: 'Line', Icon: TrendingUp },
  { type: 'area', label: 'Area', Icon: Layers },
  { type: 'pie', label: 'Pie', Icon: PieIcon },
  { type: 'scatter', label: 'Scatter', Icon: Crosshair },
];

export default function Analytics({ source, siblingSources = [], onOpenSource }: AnalyticsProps) {
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xCol, setXCol] = useState('');
  const [yCol, setYCol] = useState('');
  const [aggregation, setAggregation] = useState<Aggregation>('count');
  const [limit, setLimit] = useState(20);
  const [helpOpen, setHelpOpen] = useState(true);
  const [outlierScanCol, setOutlierScanCol] = useState('');
  const [excludedRows, setExcludedRows] = useState<Set<number>>(() => new Set());
  const [rowFlags, setRowFlags] = useState<Record<number, RowFlag>>({});
  const [exportBusy, setExportBusy] = useState(false);

  const chartWrapRef = useRef<HTMLDivElement>(null);

  const numCols = useMemo(() => numericColumns(source), [source]);

  const allColOptions = [
    { value: '', label: '— select column —' },
    ...source.columns.map((c) => ({ value: c, label: c })),
  ];

  const numColOptions = [
    { value: '', label: '— select column —' },
    ...numCols.map((c) => ({ value: c, label: c })),
  ];

  const yOptions = [
    { value: '__count__', label: 'Count (rows)' },
    ...numCols.map((c) => ({ value: c, label: c })),
  ];

  const aggOptions: { value: Aggregation; label: string }[] = [
    { value: 'count', label: 'Count' },
    { value: 'sum', label: 'Sum' },
    { value: 'avg', label: 'Average' },
    { value: 'min', label: 'Min' },
    { value: 'max', label: 'Max' },
  ];

  const limitOptions = [
    { value: '0', label: 'All' },
    ...([10, 20, 50, 100].map((n) => ({ value: String(n), label: `Top ${n}` }))),
  ];

  const effectiveYCol = yCol === '__count__' ? null : yCol;
  const effectiveAgg: Aggregation = yCol === '__count__' ? 'count' : aggregation;

  const isScatter = chartType === 'scatter';

  const outlierColEffective = useMemo(() => {
    if (outlierScanCol) return outlierScanCol;
    if (isScatter && yCol && yCol !== '__count__') return yCol;
    if (!isScatter && effectiveYCol) return effectiveYCol;
    return numCols[0] ?? '';
  }, [outlierScanCol, isScatter, yCol, effectiveYCol, numCols]);

  const suggestedOutliers = useMemo(() => {
    if (!outlierColEffective) return [] as { index: number; detail: string }[];
    if (isScatter && xCol && yCol && yCol !== '__count__') {
      return scatterOutlierIndices(source.rows, xCol, yCol, excludedRows).map(({ index, reason }) => ({
        index,
        detail: reason,
      }));
    }
    return rowOutlierIndicesForColumn(source.rows, outlierColEffective, excludedRows).map(({ index, value }) => ({
      index,
      detail: `${outlierColEffective} = ${value}`,
    }));
  }, [source.rows, outlierColEffective, isScatter, xCol, yCol, excludedRows]);

  const chartData = useMemo(() => {
    if (!xCol || chartType === 'scatter') return [];
    return aggregateRows(
      source.rows,
      xCol,
      effectiveYCol,
      effectiveAgg,
      limit === 0 ? Infinity : limit,
      excludedRows,
    );
  }, [source.rows, xCol, effectiveYCol, effectiveAgg, limit, chartType, excludedRows]);

  const scatterData = useMemo(() => {
    if (chartType !== 'scatter' || !xCol || !yCol || yCol === '__count__') return [];
    return scatterRows(source.rows, xCol, yCol, 2000, excludedRows);
  }, [source.rows, xCol, yCol, chartType, excludedRows]);

  const toggleExcludeRow = useCallback((i: number) => {
    setExcludedRows((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }, []);

  const setFlag = useCallback((i: number, flag: RowFlag | null) => {
    setRowFlags((prev) => {
      const next = { ...prev };
      if (flag == null) delete next[i];
      else next[i] = flag;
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
    (isScatter && xCol && yCol && yCol !== '__count__' && scatterData.length > 0) ||
    (!isScatter && xCol && chartData.length > 0);

  const handleDownloadPng = useCallback(async () => {
    const svg = chartWrapRef.current?.querySelector('svg');
    if (!svg) return;
    setExportBusy(true);
    try {
      const safeName = source.name.replace(/[^\w\-]+/g, '_').slice(0, 80) || 'chart';
      await downloadChartAsPng(svg, `${safeName}-chart.png`);
    } finally {
      setExportBusy(false);
    }
  }, [source.name]);

  const outlierScanOptions = [
    { value: '', label: '— auto (Y column) —' },
    ...numCols.map((c) => ({ value: c, label: c })),
  ];

  return (
    <div className="flex h-full overflow-hidden">
      {/* Controls panel */}
      <div className="w-72 shrink-0 bg-white border-r border-slate-200 overflow-y-auto p-4 flex flex-col gap-4">
        <HowChartingWorks open={helpOpen} onToggle={() => setHelpOpen((v) => !v)} />

        {source.sqlMeta && (
          <SqlRelationshipsPanel
            meta={source.sqlMeta}
            tableName={source.name}
            siblingSources={siblingSources}
            onOpenSource={onOpenSource}
          />
        )}

        {/* Chart type */}
        <div>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">Chart type</p>
          <div className="grid grid-cols-5 gap-1">
            {CHART_TYPES.map(({ type, label, Icon }) => (
              <button
                key={type}
                type="button"
                onClick={() => setChartType(type)}
                title={label}
                className={`flex flex-col items-center gap-1 p-2 rounded-lg transition-colors text-xs ${
                  chartType === type
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Icon size={16} />
                <span className="leading-none">{label}</span>
              </button>
            ))}
          </div>
        </div>

        <Select
          label={isScatter ? 'X axis (numeric)' : 'X axis / category'}
          value={xCol}
          options={isScatter ? numColOptions : allColOptions}
          onChange={setXCol}
        />

        {isScatter ? (
          <Select
            label="Y axis (numeric)"
            value={yCol}
            options={numColOptions}
            onChange={setYCol}
          />
        ) : (
          <Select
            label="Y axis / value"
            value={yCol || '__count__'}
            options={yOptions}
            onChange={(v) => setYCol(v === '__count__' ? '__count__' : v)}
          />
        )}

        {!isScatter && yCol && yCol !== '__count__' && (
          <Select
            label="Aggregation"
            value={aggregation}
            options={aggOptions}
            onChange={(v) => setAggregation(v as Aggregation)}
          />
        )}

        {!isScatter && (
          <Select
            label="Category limit"
            value={String(limit)}
            options={limitOptions}
            onChange={(v) => setLimit(Number(v))}
          />
        )}

        {/* Outliers / data quality */}
        <div className="rounded-lg border border-amber-100 bg-amber-50/40 p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 uppercase tracking-wide">
            <AlertTriangle size={14} />
            Possible outliers
          </div>
          <p className="text-[11px] text-amber-900/80 leading-relaxed">
            Uses a simple IQR rule (values outside 1.5× the box) on the scan column. Scatter mode flags points unusual on X or Y. This is a hint only—not a statistical guarantee.
          </p>
          <Select
            label="Scan column"
            value={outlierScanCol}
            options={outlierScanOptions}
            onChange={setOutlierScanCol}
            disabled={numCols.length === 0}
          />
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={excludeAllSuggested}
              disabled={suggestedOutliers.length === 0}
              className="text-[11px] px-2 py-1 rounded-md bg-amber-100 text-amber-900 border border-amber-200 hover:bg-amber-200 disabled:opacity-50"
            >
              Exclude all suggested ({suggestedOutliers.length})
            </button>
            <button
              type="button"
              onClick={clearExclusions}
              disabled={excludedRows.size === 0}
              className="text-[11px] px-2 py-1 rounded-md bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1 disabled:opacity-50"
            >
              <RotateCcw size={12} />
              Clear exclusions ({excludedRows.size})
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] border border-amber-100/80 rounded-md bg-white/80 p-1.5">
            {suggestedOutliers.length === 0 ? (
              <p className="text-slate-400 px-1 py-2">No outliers detected (need ≥4 numeric points and variation).</p>
            ) : (
              suggestedOutliers.slice(0, 40).map(({ index, detail }) => {
                const flagged = rowFlags[index];
                const excluded = excludedRows.has(index);
                return (
                  <div
                    key={index}
                    className={`flex flex-col gap-1 rounded px-1.5 py-1 border ${
                      excluded ? 'border-slate-200 bg-slate-50' : 'border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-slate-700">Row {index + 1}</span>
                      <button
                        type="button"
                        onClick={() => toggleExcludeRow(index)}
                        className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] border ${
                          excluded
                            ? 'bg-slate-200 text-slate-700 border-slate-300'
                            : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                        }`}
                        title={excluded ? 'Include this row in the chart again' : 'Hide this row from the chart'}
                      >
                        <Ban size={10} className="inline mr-0.5" />
                        {excluded ? 'Restore' : 'Exclude'}
                      </button>
                    </div>
                    <span className="text-slate-500 break-all">{detail}</span>
                    <div className="flex gap-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setFlag(index, flagged === 'erroneous' ? null : 'erroneous')}
                        className={`px-1.5 py-0.5 rounded text-[10px] border ${
                          flagged === 'erroneous'
                            ? 'bg-red-100 border-red-300 text-red-900'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        Erroneous
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlag(index, flagged === 'mistyped' ? null : 'mistyped')}
                        className={`px-1.5 py-0.5 rounded text-[10px] border ${
                          flagged === 'mistyped'
                            ? 'bg-violet-100 border-violet-300 text-violet-900'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        Mistyped
                      </button>
                    </div>
                  </div>
                );
              })
            )}
            {suggestedOutliers.length > 40 && (
              <p className="text-slate-400 px-1">…and {suggestedOutliers.length - 40} more (narrow data or export table to review)</p>
            )}
          </div>
        </div>

        <div className="mt-auto pt-2 border-t border-slate-100">
          <p className="text-xs text-slate-400">
            {isScatter
              ? `${scatterData.length.toLocaleString()} points (after exclusions)`
              : `${chartData.length} categories · ${(source.rows.length - excludedRows.size).toLocaleString()} of ${source.rows.length.toLocaleString()} rows used`}
          </p>
        </div>
      </div>

      {/* Chart area */}
      <div className="flex-1 p-6 bg-slate-50 overflow-hidden flex flex-col min-h-0">
        <div className="flex items-center justify-end gap-2 mb-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={exportBusy || !canExportChart}
            title={!canExportChart ? 'Configure axes until a chart appears' : undefined}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download size={14} />
            {exportBusy ? 'Exporting…' : 'Download chart as PNG'}
          </button>
        </div>
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 flex-1 min-h-0 p-6 flex flex-col">
          <div ref={chartWrapRef} className="flex-1 min-h-[280px] w-full">
            <ChartRenderer
              chartType={chartType}
              data={chartData}
              scatterData={scatterData}
              xCol={xCol}
              yCol={isScatter ? yCol : (yCol === '__count__' ? 'Count' : yCol)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
