import { Eye, EyeOff, InfinityIcon, List } from "lucide-react";
import { useRef } from "react";
import { useActiveTable } from "../providers/activeTable";

const Settings = () => {
	const { activeTable, showTableSettings, setTablePreferences } =
		useActiveTable();
	const panelRef = useRef<HTMLDivElement>(null);

	const showRowNumbers = activeTable.preferences.showRowNumbers;

	function toggleColumn(col: string) {
		setTablePreferences({
			hideColumns: activeTable.preferences.hideColumns.includes(col)
				? activeTable.preferences.hideColumns.filter((c) => c !== col)
				: [...activeTable.preferences.hideColumns, col],
		});
	}

	function showAll() {
		setTablePreferences({
			hideColumns: [],
		});
	}

	function hideAll() {
		setTablePreferences({
			hideColumns: activeTable.columns.map((c) => c),
		});
	}

	function getIsVisible(col: string) {
		return !activeTable.preferences.hideColumns.includes(col);
	}

	if (!showTableSettings) return null;
	return (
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
							transform:
								activeTable.preferences.scrollMode === "infinite"
									? "translateX(100%)"
									: "translateX(0)",
						}}
					/>
					<button
						onClick={() => setTablePreferences({ scrollMode: "pages" })}
						className={`relative z-10 flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 ${
							activeTable.preferences.scrollMode === "pages"
								? "text-white"
								: "text-slate-400 hover:text-slate-200"
						}`}
					>
						<List size={11} />
						Pages
					</button>
					<button
						onClick={() => setTablePreferences({ scrollMode: "infinite" })}
						className={`relative z-10 flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-colors duration-150 ${
							activeTable.preferences.scrollMode === "infinite"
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
							{activeTable.preferences.hideColumns.length}/
							{activeTable.columns.length} columns visible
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
							setTablePreferences({
								showRowNumbers: !showRowNumbers,
							})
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
					{activeTable.columns.map((col) => {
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
	);
};

export default Settings;
