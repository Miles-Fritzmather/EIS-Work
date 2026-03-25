import { useMemo, useState } from 'react';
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
import { BarChart2, TrendingUp, PieChart as PieIcon, Layers, Crosshair } from 'lucide-react';
import { DataSource } from '../types';

// ── Types ──────────────────────────────────────────────────────────────────────

type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'scatter';
type Aggregation = 'count' | 'sum' | 'avg' | 'min' | 'max';

const CHART_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
  '#06b6d4', '#f97316', '#ec4899', '#84cc16', '#6366f1',
];

// ── Data helpers ───────────────────────────────────────────────────────────────

function aggregateRows(
  rows: Record<string, unknown>[],
  xCol: string,
  yCol: string | null,
  agg: Aggregation,
  limit: number
): { x: string; y: number }[] {
  const groups = new Map<string, unknown[]>();

  for (const row of rows) {
    const key = String(row[xCol] ?? '(empty)');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row[yCol ?? ''] ?? null);
  }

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

  // Sort: numeric x values numerically, else alphabetically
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
  limit: number
): { x: number; y: number }[] {
  return rows
    .map((row) => ({ x: Number(row[xCol]), y: Number(row[yCol]) }))
    .filter((p) => !isNaN(p.x) && !isNaN(p.y))
    .slice(0, limit);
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

// ── Chart renderers ────────────────────────────────────────────────────────────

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
            <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
          <XAxis dataKey="x" tick={{ fontSize: 11 }} angle={-35} textAnchor="end" tickFormatter={tickFormatter} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip {...TOOLTIP_STYLE} />
          <Legend />
          <Area type="monotone" dataKey="y" name={yCol} stroke="#3b82f6" strokeWidth={2} fill="url(#areaGrad)" />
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

// ── Main Analytics ─────────────────────────────────────────────────────────────

interface AnalyticsProps {
  source: DataSource;
}

const CHART_TYPES: { type: ChartType; label: string; Icon: typeof BarChart2 }[] = [
  { type: 'bar', label: 'Bar', Icon: BarChart2 },
  { type: 'line', label: 'Line', Icon: TrendingUp },
  { type: 'area', label: 'Area', Icon: Layers },
  { type: 'pie', label: 'Pie', Icon: PieIcon },
  { type: 'scatter', label: 'Scatter', Icon: Crosshair },
];

export default function Analytics({ source }: AnalyticsProps) {
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [xCol, setXCol] = useState('');
  const [yCol, setYCol] = useState('');
  const [aggregation, setAggregation] = useState<Aggregation>('count');
  const [limit, setLimit] = useState(20);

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

  const chartData = useMemo(() => {
    if (!xCol || chartType === 'scatter') return [];
    return aggregateRows(source.rows, xCol, effectiveYCol, effectiveAgg, limit === 0 ? Infinity : limit);
  }, [source.rows, xCol, effectiveYCol, effectiveAgg, limit, chartType]);

  const scatterData = useMemo(() => {
    if (chartType !== 'scatter' || !xCol || !yCol || yCol === '__count__') return [];
    return scatterRows(source.rows, xCol, yCol, 2000);
  }, [source.rows, xCol, yCol, chartType]);

  const isScatter = chartType === 'scatter';

  return (
    <div className="flex h-full overflow-hidden">
      {/* Controls panel */}
      <div className="w-64 shrink-0 bg-white border-r border-slate-200 overflow-y-auto p-4 flex flex-col gap-5">
        {/* Chart type */}
        <div>
          <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2">Chart type</p>
          <div className="grid grid-cols-5 gap-1">
            {CHART_TYPES.map(({ type, label, Icon }) => (
              <button
                key={type}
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

        {/* X axis */}
        <Select
          label={isScatter ? 'X axis (numeric)' : 'X axis / category'}
          value={xCol}
          options={isScatter ? numColOptions : allColOptions}
          onChange={setXCol}
        />

        {/* Y axis */}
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

        {/* Aggregation (non-scatter, non-count) */}
        {!isScatter && yCol && yCol !== '__count__' && (
          <Select
            label="Aggregation"
            value={aggregation}
            options={aggOptions}
            onChange={(v) => setAggregation(v as Aggregation)}
          />
        )}

        {/* Category limit */}
        {!isScatter && (
          <Select
            label="Category limit"
            value={String(limit)}
            options={limitOptions}
            onChange={(v) => setLimit(Number(v))}
          />
        )}

        {/* Stats */}
        <div className="mt-auto pt-4 border-t border-slate-100">
          <p className="text-xs text-slate-400">
            {isScatter
              ? `${scatterData.length.toLocaleString()} points`
              : `${chartData.length} categories from ${source.rows.length.toLocaleString()} rows`}
          </p>
        </div>
      </div>

      {/* Chart area */}
      <div className="flex-1 p-6 bg-slate-50 overflow-hidden">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 h-full p-6">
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
  );
}
