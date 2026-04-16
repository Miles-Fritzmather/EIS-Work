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
import { usePreferences } from "./preferences";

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
	const { tables, setTablePreferences: dbSetTablePreferences } =
		useLiveDatabase();
	const { lastActiveTableName, setLastActiveTableName, persistTablePreferences } =
		usePreferences();

	const preferredName = lastActiveTableName ?? defaultTableByName;

	const [activeTableId, setActiveTableId] = useState<TableId>(() => {
		const list = Object.values(tables);
		const pick = (name?: string) =>
			name ? (list.find((t) => t.name === name)?.id ?? "") : "";
		return pick(preferredName) || pick(defaultTableByName) || Object.keys(tables)[0] || "";
	});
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
		changeActiveTable: (tableId: TableId) => {
			setActiveTableId(tableId);
			const t = tables[tableId];
			if (t) void setLastActiveTableName(t.name);
		},
		changeTableView: (view: PageView) => setTableView(view),
		toggleTableView: () =>
			setTableView((prev) => (prev === "table" ? "analytics" : "table")),
		setTablePreferences: (preferences: Partial<DataTablePreferences>) => {
			if (!activeTable) return;
			dbSetTablePreferences(activeTable.id, preferences);
			void persistTablePreferences(activeTable.name, preferences);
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
