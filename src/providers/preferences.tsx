import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import LoadingPage from "../components/LoadingDBPage";
import type { PreferredLuminosity } from "../utils/general-types";
import {
	defaultDataTablePreferences,
	type DataTablePreferences,
} from "../utils/sqlTypes";
import { useLiveDatabase } from "./database";
import { OptionsStore } from "./sync-storage-wrapper";

export type { PreferredLuminosity as PREFERENCE_PreferredLuminosity } from "../utils/general-types";

type PreferencesContextValue = {
	isMounted: boolean;

	luminosity: PreferredLuminosity;
	setLuminosity: (value: PreferredLuminosity) => Promise<void>;
	toggleDarkMode: () => Promise<void>;
	isDarkMode: () => boolean;

	closedTableNames: string[];
	setClosedTableNames: (names: string[]) => Promise<void>;

	tabOrderByTableName: string[] | null;
	setTabOrderByTableName: (order: string[] | null) => Promise<void>;

	tablePreferencesByTableName: Record<string, DataTablePreferences>;
	/** Merge into stored prefs and persist (by SQLite table name). */
	persistTablePreferences: (
		tableName: string,
		partial: Partial<DataTablePreferences>,
	) => Promise<void>;

	lastActiveTableName: string | null;
	setLastActiveTableName: (name: string | null) => Promise<void>;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function prefersDarkScheme() {
	return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolveDarkClass(luminosity: PreferredLuminosity) {
	if (luminosity === "system") return prefersDarkScheme();
	return luminosity === "dark";
}

export type PreferencesProviderProps = {
	children: ReactNode;
};

export function PreferencesProvider({ children }: PreferencesProviderProps) {
	const [isMounted, setIsMounted] = useState(false);
	const [luminosity, setLuminosityState] =
		useState<PreferredLuminosity>("system");
	const [closedTableNames, setClosedTableNamesState] = useState<string[]>([]);
	const [tabOrderByTableName, setTabOrderByTableNameState] = useState<
		string[] | null
	>(null);
	const [tablePreferencesByTableName, setTablePreferencesByTableNameState] =
		useState<Record<string, DataTablePreferences>>({});
	const [lastActiveTableName, setLastActiveTableNameState] = useState<
		string | null
	>(null);

	const darkOrLight = useCallback((): "dark" | "light" => {
		return resolveDarkClass(luminosity) ? "dark" : "light";
	}, [luminosity]);

	useEffect(() => {
		const apply = () => {
			document.documentElement.classList.toggle(
				"dark",
				resolveDarkClass(luminosity),
			);
		};
		apply();
		if (luminosity !== "system") return;
		const mq = window.matchMedia("(prefers-color-scheme: dark)");
		mq.addEventListener("change", apply);
		return () => mq.removeEventListener("change", apply);
	}, [luminosity]);

	useEffect(() => {
		let cancelled = false;

		void (async () => {
			const [
				storedLuminosity,
				storedClosed,
				storedOrder,
				storedTablePrefs,
				storedActive,
			] = await Promise.all([
				OptionsStore.get("luminosity"),
				OptionsStore.get("closedTableNames"),
				OptionsStore.get("tabOrderByTableName"),
				OptionsStore.get("tablePreferencesByTableName"),
				OptionsStore.get("lastActiveTableName"),
			]);

			if (cancelled) return;

			setLuminosityState(storedLuminosity);

			setClosedTableNamesState(storedClosed);

			setTabOrderByTableNameState(storedOrder);
			setTablePreferencesByTableNameState(storedTablePrefs);
			setLastActiveTableNameState(storedActive);
			setIsMounted(true);
		})();

		return () => {
			cancelled = true;
		};
	}, []);

	const setLuminosity = useCallback(async (value: PreferredLuminosity) => {
		setLuminosityState(value);
		await OptionsStore.set("luminosity", value);
	}, []);

	const toggleDarkMode = useCallback(async () => {
		const next = darkOrLight() === "dark" ? "light" : "dark";
		await setLuminosity(next);
	}, [darkOrLight, setLuminosity]);

	const setClosedTableNames = useCallback(async (names: string[]) => {
		setClosedTableNamesState(names);
		await OptionsStore.set("closedTableNames", names);
	}, []);

	const setTabOrderByTableName = useCallback(async (order: string[] | null) => {
		setTabOrderByTableNameState(order);
		await OptionsStore.set("tabOrderByTableName", order);
	}, []);

	const persistTablePreferences = useCallback(
		async (tableName: string, partial: Partial<DataTablePreferences>) => {
			let merged: Record<string, DataTablePreferences> = {};
			flushSync(() => {
				setTablePreferencesByTableNameState((prev) => {
					const nextEntry: DataTablePreferences = {
						...(prev[tableName] ?? defaultDataTablePreferences),
						...partial,
					};
					merged = { ...prev, [tableName]: nextEntry };
					return merged;
				});
			});
			await OptionsStore.set("tablePreferencesByTableName", merged);
		},
		[],
	);

	const setLastActiveTableName = useCallback(async (name: string | null) => {
		setLastActiveTableNameState(name);
		await OptionsStore.set("lastActiveTableName", name);
	}, []);

	const value = useMemo(
		(): PreferencesContextValue => ({
			isMounted,
			luminosity,
			setLuminosity,
			toggleDarkMode,
			isDarkMode: () => darkOrLight() === "dark",
			closedTableNames,
			setClosedTableNames,
			tabOrderByTableName,
			setTabOrderByTableName,
			tablePreferencesByTableName,
			persistTablePreferences,
			lastActiveTableName,
			setLastActiveTableName,
		}),
		[
			isMounted,
			luminosity,
			setLuminosity,
			toggleDarkMode,
			darkOrLight,
			closedTableNames,
			setClosedTableNames,
			tabOrderByTableName,
			setTabOrderByTableName,
			tablePreferencesByTableName,
			persistTablePreferences,
			lastActiveTableName,
			setLastActiveTableName,
		],
	);

	if (!isMounted) {
		return <LoadingPage />;
	}

	return (
		<PreferencesContext.Provider value={value}>
			{children}
		</PreferencesContext.Provider>
	);
}

export function usePreferences(): PreferencesContextValue {
	const ctx = useContext(PreferencesContext);
	if (!ctx || !ctx.isMounted) {
		throw new Error("usePreferences must be used within a PreferencesProvider");
	}
	return ctx;
}

/**
 * After each remote DB load, re-apply stored per-table preferences onto new `TableId`s.
 */
export function TablePreferencesHydration() {
	const { tablePreferencesByTableName } = usePreferences();
	const { tables, setTablePreferences, lastPulledAt } = useLiveDatabase();
	const tablePrefsRef = useRef(tablePreferencesByTableName);
	tablePrefsRef.current = tablePreferencesByTableName;

	useEffect(() => {
		if (!lastPulledAt || Object.keys(tables).length === 0) return;

		const snapshot = tablePrefsRef.current;
		for (const table of Object.values(tables)) {
			const stored = snapshot[table.name];
			if (stored && Object.keys(stored).length > 0) {
				setTablePreferences(table.id, {
					...defaultDataTablePreferences,
					...stored,
				});
			}
		}
	}, [lastPulledAt, tables, setTablePreferences]);

	return null;
}
