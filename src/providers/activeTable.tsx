import {
	createContext,
	type ReactNode,
	useContext,
	useMemo,
	useState,
} from "react";
import type { PageView } from "../utils/general-types";
import type {
	DataTable,
	DataTablePreferences,
	TableId,
} from "../utils/sqlTypes";
import { useLiveDatabase } from "./database";

export type ActiveTableContextValue = {
	activeTableId: TableId;
	activeTable: DataTable;
	changeActiveTable: (tableId: TableId) => void;
	tableView: PageView;
	changeTableView: (view: PageView) => void;
	toggleTableView: () => void;
	showTableSettings: boolean;
	toggleTableSettings: () => void;
	setShowTableSettings: (show: boolean) => void;
	closeTableSettings: () => void;
	openTableSettings: () => void;
	setTablePreferences: (preferences: Partial<DataTablePreferences>) => void;
};

const ActiveTableContext = createContext<ActiveTableContextValue | undefined>(
	undefined,
);

type ActiveTableProviderProps = {
	children: ReactNode;
	defaultTableByName?: string;
};

export function ActiveTableProvider({
	children,
	defaultTableByName,
}: ActiveTableProviderProps) {
	const { tables, setTablePreferences } = useLiveDatabase();

	const [activeTableId, setActiveTableId] = useState<TableId>(
		defaultTableByName
			? (Object.values(tables).find((t) => t.name === defaultTableByName)?.id ??
					"")
			: Object.keys(tables)[0],
	);
	const [tableView, setTableView] = useState<PageView>("table");
	const [showTableSettings, setShowTableSettings] = useState(false);

	const activeTable = useMemo(
		() => tables[activeTableId],
		[activeTableId, tables],
	);

	const value: ActiveTableContextValue = {
		activeTableId,
		activeTable,
		tableView,
		showTableSettings,
		setShowTableSettings,
		toggleTableSettings: () => setShowTableSettings((prev) => !prev),
		closeTableSettings: () => setShowTableSettings(false),
		openTableSettings: () => setShowTableSettings(true),
		changeActiveTable: (tableId: TableId) => setActiveTableId(tableId),
		changeTableView: (view: PageView) => setTableView(view),
		toggleTableView: () =>
			setTableView((prev) => (prev === "table" ? "analytics" : "table")),
		setTablePreferences: (preferences: Partial<DataTablePreferences>) => {
			if (!activeTable) return;
			setTablePreferences(activeTable.id, preferences);
		},
	};

	return (
		<ActiveTableContext.Provider value={value}>
			{children}
		</ActiveTableContext.Provider>
	);
}

export function useActiveTable(): ActiveTableContextValue {
	const ctx = useContext(ActiveTableContext);
	if (!ctx) {
		throw new Error("useActiveTable must be used within a ActiveTableProvider");
	}
	return ctx;
}
