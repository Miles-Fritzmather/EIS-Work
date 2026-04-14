import { Settings2Icon, X } from "lucide-react";
import { useRef } from "react";
import { useActiveTable } from "../providers/activeTable";
import { useLiveDatabase } from "../providers/database";

export default function TabBar() {
	const { stableTables } = useLiveDatabase();
	const {
		activeTableId,
		changeActiveTable,
		showTableSettings,
		toggleTableSettings,
		closeTableSettings,
	} = useActiveTable();
	const settingsBtnRef = useRef<HTMLSpanElement>(null);

	// Close panel on tab switch
	const prevActiveTableId = useRef(activeTableId);
	if (prevActiveTableId.current !== activeTableId) {
		prevActiveTableId.current = activeTableId;
		closeTableSettings();
	}

	return (
		<div className="flex items-center overflow-x-auto px-2 pt-2 gap-1">
			{stableTables.map((table) => {
				const isActive = table.id === activeTableId;
				return (
					<button
						key={table.id}
						onClick={() => changeActiveTable(table.id)}
						className={`flex items-center gap-1.5 px-3 py-1.5 rounded-t-lg text-xs font-medium whitespace-nowrap ${
							isActive
								? "bg-slate-800 text-slate-100"
								: "bg-slate-700 text-slate-300 hover:bg-slate-600 hover:text-slate-100"
						}`}
					>
						<span className="truncate" style={{ fontSize: "13px" }}>
							{table.name}
						</span>
						<span className={isActive ? "text-slate-500" : "text-slate-500"}>
							({table.rows.length.toLocaleString()})
						</span>

						{/* Settings toggle — active tab + table view only */}
						{isActive && (
							<span
								ref={settingsBtnRef}
								role="button"
								tabIndex={0}
								title="Table settings"
								onClick={(e) => {
									e.stopPropagation();
									toggleTableSettings();
								}}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.stopPropagation();
										toggleTableSettings();
									}
								}}
								className={`p-0.5 rounded ${
									showTableSettings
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
								changeActiveTable(stableTables[0].id);
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter") {
									e.stopPropagation();
									changeActiveTable(stableTables[0].id);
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
		</div>
	);
}
