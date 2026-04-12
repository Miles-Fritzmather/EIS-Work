import type { Updater, VisibilityState } from "@tanstack/react-table";
import {
	BarChart2,
	Eye,
	EyeOff,
	Infinity as InfinityIcon,
	List,
	LogOut,
	Plus,
	Settings2Icon,
	Table2,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DataSource, PageView } from "../types";

interface TabBarProps {
	sources: DataSource[];
	activeId: string;
	view: PageView;
	onSelect: (id: string) => void;
	onClose: (id: string) => void;
	onViewChange: (view: PageView) => void;
	onAddFile: () => void;
	activeColumns: string[];
	columnVisibility: VisibilityState;
	onColumnVisibilityChange: (updater: Updater<VisibilityState>) => void;
	virtualScroll: boolean;
	onVirtualScrollChange: (v: boolean) => void;
	onSignOut?: () => void;
}

export default function TabBar({
	sources,
	activeId,
	view,
	onSelect,
	onClose,
	onViewChange,
	onAddFile,
	activeColumns,
	columnVisibility,
	onColumnVisibilityChange,
	virtualScroll,
	onVirtualScrollChange,
	onSignOut,
}: TabBarProps) {
	const [showPanel, setShowPanel] = useState(false);
	const panelRef = useRef<HTMLDivElement>(null);
	const settingsBtnRef = useRef<HTMLSpanElement>(null);

	// Close panel on tab switch
	const prevActiveId = useRef(activeId);
	if (prevActiveId.current !== activeId) {
		prevActiveId.current = activeId;
		setShowPanel(false);
	}

	// Close on outside click
	useEffect(() => {
		if (!showPanel) return;
		function onMouseDown(e: MouseEvent) {
			const t = e.target as Node;
			if (
				!panelRef.current?.contains(t) &&
				!settingsBtnRef.current?.contains(t)
			) {
				setShowPanel(false);
			}
		}
		document.addEventListener("mousedown", onMouseDown);
		return () => document.removeEventListener("mousedown", onMouseDown);
	}, [showPanel]);

	function getIsVisible(col: string) {
		return columnVisibility[col] !== false;
	}

	function toggleColumn(col: string) {
		onColumnVisibilityChange((prev: VisibilityState) => ({
			...prev,
			[col]: prev[col] === false,
		}));
	}

	function showAll() {
		onColumnVisibilityChange(
			Object.fromEntries(activeColumns.map((c) => [c, true])),
		);
	}

	function hideAll() {
		onColumnVisibilityChange(
			Object.fromEntries(activeColumns.map((c) => [c, false])),
		);
	}

	const showRowNumbers = columnVisibility["__row_number__"] !== false;
	const visibleCount =
		activeColumns.filter(getIsVisible).length + (showRowNumbers ? 1 : 0);

	return (
		<div className="flex flex-col bg-slate-900 text-white">
			{/* Top nav */}
			<div className="flex items-center justify-between px-4 py-2 border-b border-slate-700">
				<span className="text-sm font-semibold text-slate-200 tracking-wide">
					Data Explorer
				</span>
				<div className="flex items-center gap-3">
					{onSignOut && (
						<button
							type="button"
							onClick={onSignOut}
							className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-100"
						>
							<LogOut size={13} />
							Sign out
						</button>
					)}
				<div className="flex items-center gap-1 bg-slate-800 rounded-lg p-1">
					{(["table", "analytics"] as const).map((v) => (
						<button
							key={v}
							onClick={() => onViewChange(v)}
							className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
								view === v
									? "bg-blue-600 text-white shadow-sm"
									: "text-slate-400 hover:text-slate-200 hover:bg-slate-700"
							}`}
						>
							{v === "table" ? <Table2 size={13} /> : <BarChart2 size={13} />}
							{v.charAt(0).toUpperCase() + v.slice(1)}
						</button>
					))}
				</div>
				</div>
			</div>

			{/* Source tabs */}
			<div className="flex items-center overflow-x-auto px-2 pt-2 gap-1">
				{sources.map((source) => {
					const isActive = source.id === activeId;
					return (
						<button
							key={source.id}
							onClick={() => onSelect(source.id)}
							className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg text-xs font-medium whitespace-nowrap ${
								isActive
									? "bg-slate-800 text-slate-100"
									: "bg-slate-700 text-slate-300 hover:bg-slate-600 hover:text-slate-100"
							}`}
						>
							<span
								className="max-w-[120px] truncate"
								style={{ fontSize: "13px" }}
							>
								{source.name}
							</span>
							<span className={isActive ? "text-slate-500" : "text-slate-500"}>
								({source.rows.length.toLocaleString()})
							</span>

							{/* Settings toggle — active tab + table view only */}
							{isActive && view === "table" && (
								<span
									ref={settingsBtnRef}
									role="button"
									tabIndex={0}
									title="Table settings"
									onClick={(e) => {
										e.stopPropagation();
										setShowPanel((v) => !v);
									}}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.stopPropagation();
											setShowPanel((v) => !v);
										}
									}}
									className={`p-0.5 rounded ${
										showPanel
											? "bg-blue-500/30 text-blue-300"
											: "text-slate-500 hover:bg-slate-700 hover:text-slate-300"
									}`}
								>
									<Settings2Icon size={12} />
								</span>
							)}

							{/* Close tab */}
							<span
								role="button"
								tabIndex={0}
								onClick={(e) => {
									e.stopPropagation();
									onClose(source.id);
								}}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.stopPropagation();
										onClose(source.id);
									}
								}}
								className={`p-0.5 rounded hover:bg-red-500/20 hover:text-red-400 ${
									isActive ? "text-slate-500" : "text-slate-500"
								}`}
							>
								<X size={11} />
							</span>
						</button>
					);
				})}

				<button
					onClick={onAddFile}
					className="flex items-center gap-1 px-2 py-1.5 rounded-t-lg text-xs text-slate-400 hover:text-slate-200 hover:bg-slate-700 whitespace-nowrap"
				>
					<Plus size={13} />
					Add file
				</button>
			</div>

			{/* Settings panel — slides in below tabs */}
			{showPanel && (
				<div
					ref={panelRef}
					className="bg-slate-800 border-t border-slate-700/60 px-4 py-3 flex flex-col gap-3"
				>
					{/* Scroll mode toggle */}
					<div className="flex items-center justify-between border-slate-700/60">
						<span className="text-xs font-semibold text-slate-300 uppercase tracking-wide">
							Scroll mode
						</span>
						<div className="relative flex items-center bg-slate-700 rounded-lg p-0.5">
							{/* Sliding pill */}
							<div
								className="absolute top-0.5 bottom-0.5 w-[calc(50%-2px)] rounded-md bg-slate-500 transition-transform duration-200 ease-in-out"
								style={{
									left: "2px",
									transform: virtualScroll
										? "translateX(100%)"
										: "translateX(0)",
								}}
							/>
							<button
								onClick={() => onVirtualScrollChange(false)}
								className={`relative z-10 flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 ${
									!virtualScroll
										? "text-white"
										: "text-slate-400 hover:text-slate-200"
								}`}
							>
								<List size={11} />
								Pages
							</button>
							<button
								onClick={() => onVirtualScrollChange(true)}
								className={`relative z-10 flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 ${
									virtualScroll
										? "text-white"
										: "text-slate-400 hover:text-slate-200"
								}`}
							>
								<InfinityIcon size={11} />
								Infinite
							</button>
						</div>
					</div>

					{/* Header */}
					<span>
						<div className="flex items-center justify-between">
							<span className="text-xs font-semibold text-slate-300 uppercase tracking-wide">
								Table settings
								<span className="ml-1.5 font-normal normal-case text-slate-500">
									{visibleCount}/{activeColumns.length + 1} columns visible
								</span>
							</span>
							<div className="flex gap-2">
								<button
									onClick={showAll}
									className="text-xs text-blue-400 hover:text-blue-300"
								>
									Show all
								</button>
								<span className="text-slate-600">·</span>
								<button
									onClick={hideAll}
									className="text-xs text-slate-400 hover:text-slate-300"
								>
									Hide all
								</button>
							</div>
						</div>
						{/* Column chips */}
						<div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto mb-3">
							{/* Row number chip */}
							<button
								onClick={() =>
									onColumnVisibilityChange((prev: VisibilityState) => ({
										...prev,
										__row_number__: !showRowNumbers,
									}))
								}
								className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs ${
									showRowNumbers
										? "bg-slate-600 text-slate-100 hover:bg-slate-500"
										: "bg-slate-900 text-slate-500 hover:bg-slate-700 hover:text-slate-300"
								}`}
							>
								{showRowNumbers ? <Eye size={10} /> : <EyeOff size={10} />}
								<span># Row no.</span>
							</button>
							{activeColumns.map((col) => {
								const visible = getIsVisible(col);
								return (
									<button
										key={col}
										onClick={() => toggleColumn(col)}
										className={`flex items-center gap-1 px-2 py-1 rounded-md text-xs ${
											visible
												? "bg-slate-600 text-slate-100 hover:bg-slate-500"
												: "bg-slate-900 text-slate-500 hover:bg-slate-700 hover:text-slate-300"
										}`}
									>
										{visible ? <Eye size={10} /> : <EyeOff size={10} />}
										<span className="max-w-[120px] truncate">{col}</span>
									</button>
								);
							})}
						</div>
					</span>
				</div>
			)}
		</div>
	);
}
