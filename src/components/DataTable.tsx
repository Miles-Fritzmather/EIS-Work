import {
	closestCenter,
	DndContext,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
	type DragEndEvent,
} from "@dnd-kit/core";
import {
	arrayMove,
	horizontalListSortingStrategy,
	SortableContext,
	sortableKeyboardCoordinates,
	useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
	flexRender,
	getCoreRowModel,
	getFilteredRowModel,
	getPaginationRowModel,
	getSortedRowModel,
	useReactTable,
	type ColumnDef,
	type ColumnFiltersState,
	type FilterFn,
	type ColumnOrderState,
	type Header,
	type SortingState,
	type VisibilityState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ChevronsLeft,
	ChevronsRight,
	ChevronsUpDown,
	ChevronUp,
	GripVertical,
	X,
} from "lucide-react";
import {
	CSSProperties,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useActiveTable } from "../providers/activeTable";
import {
	formatCellValue,
	getCellFilterHaystacks,
} from "../utils/formatCellValue";
import {
	defaultDataTablePreferences,
	type DataTable as DataTableModel,
} from "../utils/sqlTypes";

const FALLBACK_TABLE: DataTableModel = {
	id: "__none__",
	name: "",
	columns: [],
	rows: [],
	preferences: defaultDataTablePreferences,
};

// ── Draggable column header ───────────────────────────────────────────────────

interface DraggableHeaderProps {
	header: Header<Record<string, unknown>, unknown>;
	filterValue: string;
	onFilterChange: (columnId: string, value: string) => void;
	scrollContainerRef: RefObject<HTMLDivElement | null>;
}

const FILTER_PORTAL_Z = 200;

function DraggableHeader({
	header,
	filterValue,
	onFilterChange,
	scrollContainerRef,
}: DraggableHeaderProps) {
	const { attributes, isDragging, listeners, setNodeRef, transform } =
		useSortable({
			id: header.column.id,
		});

	const thRef = useRef<HTMLTableCellElement | null>(null);
	const closeHoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const [headerHover, setHeaderHover] = useState(false);
	const [menuHover, setMenuHover] = useState(false);
	const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
	const [menuEnterAnim, setMenuEnterAnim] = useState(false);

	const hasFilter = filterValue.length > 0;
	const filterPanelOpen = hasFilter || headerHover || menuHover;

	const clearHoverCloseTimer = useCallback(() => {
		if (closeHoverTimer.current) {
			clearTimeout(closeHoverTimer.current);
			closeHoverTimer.current = null;
		}
	}, []);

	const scheduleHoverClose = useCallback(() => {
		clearHoverCloseTimer();
		closeHoverTimer.current = setTimeout(() => {
			setHeaderHover(false);
			setMenuHover(false);
		}, 160);
	}, [clearHoverCloseTimer]);

	useEffect(() => () => clearHoverCloseTimer(), [clearHoverCloseTimer]);

	const updateAnchor = useCallback(() => {
		const el = thRef.current;
		if (!el) return;
		setAnchorRect(el.getBoundingClientRect());
	}, []);

	useLayoutEffect(() => {
		if (!filterPanelOpen) {
			setAnchorRect(null);
			setMenuEnterAnim(false);
			return;
		}
		updateAnchor();
		const id = requestAnimationFrame(() => setMenuEnterAnim(true));
		return () => cancelAnimationFrame(id);
	}, [filterPanelOpen, updateAnchor]);

	useEffect(() => {
		if (!filterPanelOpen) return;
		const sc = scrollContainerRef.current;
		const onScrollOrResize = () => updateAnchor();
		window.addEventListener("resize", onScrollOrResize);
		sc?.addEventListener("scroll", onScrollOrResize, { passive: true });
		return () => {
			window.removeEventListener("resize", onScrollOrResize);
			sc?.removeEventListener("scroll", onScrollOrResize);
		};
	}, [filterPanelOpen, scrollContainerRef, updateAnchor]);

	function setThRef(node: HTMLTableCellElement | null) {
		thRef.current = node;
		setNodeRef(node);
	}

	if (transform) {
		transform.y = 0;
	}

	const style: CSSProperties = {
		transform: CSS.Translate.toString(transform),
		transition: isDragging ? undefined : "transform 200ms ease",
		opacity: isDragging ? 0.7 : 1,
		zIndex: isDragging ? 20 : 1,
		position: "relative",
		whiteSpace: "nowrap",
	};

	const sortDir = header.column.getIsSorted();
	const colId = header.column.id;

	const portalRect =
		filterPanelOpen && thRef.current
			? anchorRect ?? thRef.current.getBoundingClientRect()
			: null;

	const filterMenu =
		filterPanelOpen &&
		portalRect &&
		createPortal(
			<div
				className="fixed box-border max-w-[calc(100vw-0.5rem)] rounded-b-lg border border-t-0 shadow-xl ring-1 ring-black/15 motion-reduce:transition-none transition-[opacity,transform] duration-200 ease-out"
				style={{
					left: portalRect.left,
					top: portalRect.bottom - 1,
					width: portalRect.width,
					zIndex: FILTER_PORTAL_Z,
					opacity: menuEnterAnim ? 1 : 0,
					transform: menuEnterAnim ? "translateY(0)" : "translateY(-10px)",
					...(hasFilter
						? {
								borderColor: "rgb(248 113 113 / 0.55)",
								background: "rgb(69 10 10 / 0.96)",
							}
						: {
								borderColor: "rgb(51 65 85)",
								background: "rgb(30 41 59 / 0.98)",
							}),
				}}
				onMouseEnter={() => {
					clearHoverCloseTimer();
					setMenuHover(true);
				}}
				onMouseLeave={() => {
					setMenuHover(false);
					if (!hasFilter) scheduleHoverClose();
				}}
				role="presentation"
			>
				<div className="p-2 pt-1.5 min-w-0">
					<div className="relative min-w-0">
						<input
							value={filterValue}
							onChange={(e) => onFilterChange(colId, e.target.value)}
							placeholder="Filter…"
							className={`w-full min-w-0 text-slate-100 placeholder-slate-400 text-xs rounded px-2 py-1.5 border focus:outline-none focus:ring-1 transition-colors duration-200 ${
								hasFilter
									? "bg-red-950/60 border-red-400 focus:border-red-400 focus:ring-red-400/50"
									: "bg-slate-600 border-slate-500 focus:border-blue-400 focus:ring-blue-400"
							}`}
						/>
						{filterValue && (
							<button
								type="button"
								onClick={() => onFilterChange(colId, "")}
								className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-200"
								aria-label="Clear filter"
							>
								<X size={10} />
							</button>
						)}
					</div>
				</div>
			</div>,
			document.body,
		);

	return (
		<>
			<th
				ref={setThRef}
				style={style}
				onMouseEnter={() => {
					clearHoverCloseTimer();
					setHeaderHover(true);
				}}
				onMouseLeave={() => {
					setHeaderHover(false);
					if (!hasFilter) scheduleHoverClose();
				}}
				className={`text-left text-xs font-semibold uppercase tracking-wider select-none px-0 py-0 border-r last:border-r-0 transition-[background-color,box-shadow] duration-200 ${
					hasFilter
						? "bg-slate-900 text-slate-100 border-slate-700 shadow-[inset_0_-2px_0_0_rgb(248_113_113)]"
						: "bg-slate-800 text-slate-100 border-slate-700"
				}`}
			>
				<div className="flex items-center h-10 gap-1 px-3">
					<button
						{...listeners}
						{...attributes}
						className="cursor-grab active:cursor-grabbing p-1 text-slate-500 hover:text-slate-300 transition-colors touch-none shrink-0"
						tabIndex={-1}
					>
						<GripVertical size={13} />
					</button>
					<button
						onClick={header.column.getToggleSortingHandler()}
						className="flex items-center gap-1 flex-1 min-w-0 hover:text-white transition-colors text-left"
					>
						<span className="truncate">
							{flexRender(header.column.columnDef.header, header.getContext())}
						</span>
						<span className="shrink-0">
							{sortDir === "asc" ? (
								<ChevronUp size={13} className="text-blue-400" />
							) : sortDir === "desc" ? (
								<ChevronDown size={13} className="text-blue-400" />
							) : (
								<ChevronsUpDown size={13} className="text-slate-500" />
							)}
						</span>
					</button>
				</div>
			</th>
			{filterMenu}
		</>
	);
}

// ── Main DataTable ────────────────────────────────────────────────────────────

const ROW_HEIGHT = 37; // px — must match the tr height below
const DEFAULT_PAGE_SIZE = 50;

export default function DataTable() {
	const { activeTable, setTablePreferences } = useActiveTable();

	const columnVisibility = useMemo<VisibilityState>(() => {
		const vis: VisibilityState = {};
		for (const col of activeTable.columns) {
			vis[col] = !activeTable.preferences.hideColumns.includes(col);
		}
		return vis;
	}, [activeTable.columns, activeTable.preferences.hideColumns]);

	const virtualScroll = activeTable.preferences.scrollMode === "infinite";
	const [sorting, setSorting] = useState<SortingState>([]);
	const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
	const [columnOrder, setColumnOrder] = useState<ColumnOrderState>(() => [
		...activeTable.columns,
	]);
	const [pagination, setPagination] = useState({
		pageIndex: 0,
		pageSize: DEFAULT_PAGE_SIZE,
	});
	const [filterInputs, setFilterInputs] = useState<Record<string, string>>({});

	const tableContainerRef = useRef<HTMLDivElement>(null);

	// Reset per-column state when source changes (tab switch uses key prop, but guard anyway)
	const prevSourceId = useRef(activeTable.id);
	if (prevSourceId.current !== activeTable.id) {
		prevSourceId.current = activeTable.id;
		setSorting([]);
		setColumnFilters([]);
		setColumnOrder([...activeTable.columns]);
		setPagination({ pageIndex: 0, pageSize: DEFAULT_PAGE_SIZE });
		setFilterInputs({});
	}

	const columnDefs = useMemo<ColumnDef<Record<string, unknown>>[]>(() => {
		const sqlMeta = activeTable.sqlMeta;
		const includesStringFkAware: FilterFn<Record<string, unknown>> = (
			row,
			columnId,
			filterValue,
		) => {
			const q = filterValue as string | undefined;
			if (q === undefined || q === "") return true;
			const needle = q.toLowerCase();
			const value = row.getValue(columnId);
			if (value === null || value === undefined) return false;
			const haystacks = getCellFilterHaystacks(columnId, value, sqlMeta);
			return haystacks.some((h) => h.toLowerCase().includes(needle));
		};

		return activeTable.columns.map((col) => ({
			id: col,
			accessorKey: col,
			header: col,
			filterFn: includesStringFkAware,
			cell: (info) => {
				const formatted = formatCellValue(
					col,
					info.getValue(),
					activeTable.sqlMeta,
				);
				return formatted.content;
			},
		}));
	}, [activeTable.columns, activeTable.sqlMeta]);

	const table = useReactTable({
		data: activeTable.rows,
		columns: columnDefs,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		getPaginationRowModel: getPaginationRowModel(),
		onSortingChange: setSorting,
		onColumnFiltersChange: setColumnFilters,
		onColumnVisibilityChange: (updater) => {
			const next =
				typeof updater === "function" ? updater(columnVisibility) : updater;
			const hideColumns = activeTable.columns.filter(
				(col) => next[col] === false,
			);
			setTablePreferences({ hideColumns });
		},
		onColumnOrderChange: setColumnOrder,
		onPaginationChange: setPagination,
		state: {
			sorting,
			columnFilters,
			columnVisibility,
			columnOrder,
			pagination,
		},
	});

	// In virtual mode use all sorted+filtered rows; in paged mode use current page
	const pageRows = table.getRowModel().rows;
	const allSortedRows = virtualScroll
		? table.getSortedRowModel().rows
		: pageRows;
	const displayRows = virtualScroll ? allSortedRows : pageRows;

	// ── Virtualizer ─────────────────────────────────────────────────────────────
	const rowVirtualizer = useVirtualizer({
		count: virtualScroll ? displayRows.length : 0,
		getScrollElement: () => tableContainerRef.current,
		estimateSize: () => ROW_HEIGHT,
		overscan: 20,
	});

	const virtualItems = rowVirtualizer.getVirtualItems();
	const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0;
	const paddingBottom =
		virtualItems.length > 0
			? rowVirtualizer.getTotalSize() -
				virtualItems[virtualItems.length - 1].end
			: 0;

	// Scroll to top whenever filters, sort, or mode changes
	useEffect(() => {
		tableContainerRef.current?.scrollTo({ top: 0 });
		setPagination((p) => ({ ...p, pageIndex: 0 }));
	}, [columnFilters, sorting, virtualScroll]);

	// ── DnD ─────────────────────────────────────────────────────────────────────
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	function handleDragEnd(event: DragEndEvent) {
		const { active, over } = event;
		if (!over || active.id === over.id) return;

		setColumnOrder((prev) => {
			const order = prev.length > 0 ? prev : [...activeTable.columns];
			const oldIdx = order.indexOf(active.id as string);
			const newIdx = order.indexOf(over.id as string);
			if (oldIdx < 0 || newIdx < 0) return order;
			return arrayMove(order, oldIdx, newIdx);
		});
	}

	// ── Filters ──────────────────────────────────────────────────────────────────
	function handleFilterChange(colId: string, value: string) {
		setFilterInputs((prev) => ({ ...prev, [colId]: value }));
		table.getColumn(colId)?.setFilterValue(value || undefined);
	}

	function clearAllFilters() {
		setFilterInputs({});
		setColumnFilters([]);
	}

	// ── Derived values ────────────────────────────────────────────────────────────
	const visibleHeaders = table.getHeaderGroups()[0]?.headers ?? [];
	const orderedColumnIds = visibleHeaders
		.filter((h) => h.column.getIsVisible())
		.map((h) => h.column.id);
	const hasActiveFilters = columnFilters.length > 0;
	const { pageIndex, pageSize } = table.getState().pagination;
	const pageCount = table.getPageCount();
	const visibleColCount = visibleHeaders.filter((h) =>
		h.column.getIsVisible(),
	).length;
	const showRowNumber = activeTable.preferences.showRowNumbers;

	// ── Render ────────────────────────────────────────────────────────────────────
	return (
		<div className="flex flex-col h-full border-t border-slate-700">
			{/* Slim toolbar */}
			{hasActiveFilters && (
				<button
					onClick={clearAllFilters}
					className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-red-50 hover:bg-red-100 text-red-600 rounded-lg fixed bottom-6 right-6 z-50 shadow-lg"
				>
					<X size={12} />
					Clear All Filters
				</button>
			)}

			{/* Table scroll container */}
			<div ref={tableContainerRef} className="flex-1 overflow-auto">
				<DndContext
					sensors={sensors}
					collisionDetection={closestCenter}
					onDragEnd={handleDragEnd}
				>
					<table className="border-separate border-spacing-0 w-full text-sm">
						<thead className="bg-slate-800 sticky top-0 z-10">
							{/* Column headers */}
							<tr className="bg-slate-800">
								{showRowNumber && (
									<th className="bg-slate-800 w-10 px-3 text-xs font-semibold text-slate-400 border-r border-slate-700 text-right select-none sticky left-0 z-20">
										#
									</th>
								)}
								<SortableContext
									items={orderedColumnIds}
									strategy={horizontalListSortingStrategy}
								>
									{visibleHeaders
										.filter((h) => h.column.getIsVisible())
										.map((header) => (
											<DraggableHeader
												key={header.id}
												header={header}
												filterValue={filterInputs[header.column.id] ?? ""}
												onFilterChange={handleFilterChange}
												scrollContainerRef={tableContainerRef}
											/>
										))}
								</SortableContext>
							</tr>
						</thead>

						<tbody>
							{/* Virtual scroll mode */}
							{virtualScroll ? (
								<>
									{paddingTop > 0 && (
										<tr>
											<td
												colSpan={visibleColCount + (showRowNumber ? 1 : 0)}
												style={{ height: paddingTop }}
												className="p-0"
											/>
										</tr>
									)}
									{virtualItems.map((vRow) => {
										const row = displayRows[vRow.index];
										const rowBg =
											vRow.index % 2 === 0 ? "bg-white" : "bg-slate-50";
										return (
											<tr
												key={row.id}
												style={{ height: ROW_HEIGHT }}
												className={`border-b border-slate-100 ${rowBg} hover:bg-blue-50/50`}
											>
												{showRowNumber && (
													<td
														className={`text-right px-3 text-xs text-slate-300 border-r border-slate-100 sticky left-0 z-[1] ${rowBg}`}
													>
														{vRow.index + 1}
													</td>
												)}
												{row.getVisibleCells().map((cell) => (
													<td
														key={cell.id}
														className="px-3 py-2 text-slate-700 max-w-[280px] truncate border-r border-slate-100 last:border-r-0"
														title={
															formatCellValue(
																cell.column.id,
																cell.getValue(),
																activeTable.sqlMeta,
															).title
														}
													>
														{flexRender(
															cell.column.columnDef.cell,
															cell.getContext(),
														)}
													</td>
												))}
											</tr>
										);
									})}
									{paddingBottom > 0 && (
										<tr>
											<td
												colSpan={visibleColCount + (showRowNumber ? 1 : 0)}
												style={{ height: paddingBottom }}
												className="p-0"
											/>
										</tr>
									)}
								</>
							) : (
								/* Paginated mode */
								<>
									{pageRows.map((row, rowIdx) => {
										const rowBg = rowIdx % 2 === 0 ? "bg-white" : "bg-slate-50";
										return (
											<tr
												key={row.id}
												style={{ height: ROW_HEIGHT }}
												className={`border-b border-slate-100 ${rowBg} hover:bg-blue-50/50`}
											>
												{showRowNumber && (
													<td
														className={`text-right px-3 text-xs text-slate-300 border-r border-slate-100 sticky left-0 z-[1] ${rowBg}`}
													>
														{pageIndex * pageSize + rowIdx + 1}
													</td>
												)}
												{row.getVisibleCells().map((cell) => (
													<td
														key={cell.id}
														className="px-3 py-2 text-slate-700 max-w-[280px] truncate border-r border-slate-100 last:border-r-0"
														title={
															formatCellValue(
																cell.column.id,
																cell.getValue(),
																activeTable.sqlMeta,
															).title
														}
													>
														{flexRender(
															cell.column.columnDef.cell,
															cell.getContext(),
														)}
													</td>
												))}
											</tr>
										);
									})}
								</>
							)}

							{displayRows.length === 0 && (
								<tr>
									<td
										colSpan={visibleColCount + (showRowNumber ? 1 : 0)}
										className="text-center py-16 text-slate-400 text-sm"
									>
										No rows match the current filters.
									</td>
								</tr>
							)}
						</tbody>
					</table>
				</DndContext>
			</div>

			{/* Pagination footer — hidden in virtual scroll mode */}
			{!virtualScroll && (
				<div className="flex items-center justify-between px-4 py-2 bg-white border-t border-slate-100 flex-wrap gap-2">
					<div className="flex items-center gap-1.5">
						<span className="text-xs text-slate-400 mr-1">Rows/page:</span>
						{[25, 50, 100, 250].map((n) => (
							<button
								key={n}
								onClick={() => table.setPageSize(n)}
								className={`px-2 py-1 text-xs rounded ${
									pageSize === n
										? "bg-blue-600 text-white font-medium"
										: "bg-slate-100 text-slate-500 hover:bg-slate-200"
								}`}
							>
								{n}
							</button>
						))}
					</div>

					<div className="flex items-center gap-0.5 text-slate-600">
						<button
							onClick={() => table.setPageIndex(0)}
							disabled={!table.getCanPreviousPage()}
							className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
						>
							<ChevronsLeft size={14} />
						</button>
						<button
							onClick={() => table.previousPage()}
							disabled={!table.getCanPreviousPage()}
							className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
						>
							<ChevronLeft size={14} />
						</button>
						<span className="px-2 text-xs">
							<span className="font-medium">{pageIndex + 1}</span>
							{" / "}
							<span className="font-medium">{pageCount || 1}</span>
						</span>
						<button
							onClick={() => table.nextPage()}
							disabled={!table.getCanNextPage()}
							className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
						>
							<ChevronRight size={14} />
						</button>
						<button
							onClick={() => table.setPageIndex(pageCount - 1)}
							disabled={!table.getCanNextPage()}
							className="p-1.5 rounded hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
						>
							<ChevronsRight size={14} />
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
