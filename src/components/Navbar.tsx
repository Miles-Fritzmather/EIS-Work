import { BarChart2, LogOut, RefreshCcw, Table2 } from "lucide-react";
import { useActiveTable } from "../providers/activeTable";
import { useLiveDatabase } from "../providers/database";
import { TABLE_VIEWS } from "../utils/general-types";
import { signOutAndReload } from "../utils/signOut";
import Chip from "./Chip";

function formatDate(date: Date) {
	if (new Date().getTime() - date.getTime() < 10 * 60 * 1000) {
		return "Just now";
	}
	if (new Date().getTime() - date.getTime() < 60 * 60 * 1000) {
		return "1 hour ago";
	}
	if (new Date().getTime() - date.getTime() < 24 * 60 * 60 * 1000) {
		return "1 day ago";
	}
	return date.toLocaleString("en-US", {
		dateStyle: "short",
		timeStyle: "short",
	});
}

const Navbar = () => {
	const { lastPulledAt, dataUpdatedAt, refresh } = useLiveDatabase();
	const { tableView, changeTableView } = useActiveTable();

	return (
		<div className="flex items-center justify-between px-4 py-2 border-b border-slate-700">
			<span className="flex items-center gap-4">
				<span className="text-lg font-semibold text-slate-200 tracking-wide">
					ESRI Watershed Master Database
				</span>
				<Chip textStyling>
					Database Last updated:{" "}
					{dataUpdatedAt ? formatDate(dataUpdatedAt) : "Never"}
				</Chip>
				<Chip
					className="gap-2 px-3 py-1.5 hover:text-slate-100 group/refresh group-hover:text-slate-100"
					onClick={() => void refresh()}
				>
					<RefreshCcw
						size={13}
						className="flex items-center gap-1 text-xs text-slate-400 rounded-md font-medium group-hover/refresh:text-slate-100"
					/>

					<span className="text-xs text-slate-400 font-medium group-hover/refresh:text-slate-100">
						{"Refresh website (last: " +
							(lastPulledAt ? formatDate(lastPulledAt) : "Never") +
							")"}
					</span>
				</Chip>
				<div className="flex items-center gap-1 bg-slate-800 rounded-full"></div>
			</span>
			<div className="flex items-center gap-4">
				<div className="flex items-center gap-1 bg-slate-800 rounded-lg p-1">
					{TABLE_VIEWS.map((v) => (
						<button
							key={v}
							onClick={() => changeTableView(v)}
							className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
								tableView === v
									? "bg-blue-600 text-white shadow-sm"
									: "text-slate-400 hover:text-slate-200 hover:bg-slate-700"
							}`}
						>
							{v === "table" ? <Table2 size={13} /> : <BarChart2 size={13} />}
							{v.charAt(0).toUpperCase() + v.slice(1)}
						</button>
					))}
				</div>
				<div className="flex items-center gap-1 bg-slate-800 rounded-full p-0.5 hover:bg-red-500/20 transition-colors duration-200 group">
					<button
						type="button"
						onClick={() => void signOutAndReload()}
						className="flex items-center gap-1 text-xs text-slate-400 px-3 py-1.5 rounded-md font-medium transition-colors duration-200 group-hover:text-red-500"
					>
						<LogOut size={13} />
						Sign out
					</button>
				</div>
			</div>
		</div>
	);
};

export default Navbar;
