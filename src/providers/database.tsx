import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import LoadingDBPage from "../components/LoadingDBPage";
import type {
	RemoteApiErrorBody,
	RemoteErrorState,
} from "../utils/general-types";
import { parseSQLite } from "../utils/sqlParser";
import {
	dataTablePreferencesEqual,
	type DataTable,
	type DataTablePreferences,
	type TableId,
} from "../utils/sqlTypes";

const REMOTE_DB_API = "/api/remote-db";

export type LiveDatabaseContextValue = {
	tables: Record<TableId, DataTable>;
	stableTables: DataTable[];
	isLoading: boolean;
	remoteError: RemoteErrorState | null;
	remoteAttemptDone: boolean;
	retry: () => void;
	setRefreshInterval: (interval: number) => void;
	disableAutoRefresh: () => void;
	refreshInterval: number | null;
	refresh: () => Promise<void>;
	lastPulledAt: Date | null;
	dataUpdatedAt: Date | null;
	mounted: boolean;
	setTablePreferences: (
		tableId: TableId,
		preferences: Partial<DataTablePreferences>,
	) => void;
};

const LiveDatabaseContext = createContext<LiveDatabaseContextValue | undefined>(
	undefined,
);

type LiveDatabaseProviderProps = {
	children: ReactNode;
	onRemoteSourcesLoaded?: (sources: DataTable[]) => void;
	stableTableOrder?: TableId[];
	alternateTableNames?: Record<TableId, string>;
};

function sortTables(tables: DataTable[], order: TableId[]) {
	const [inOrder, rest] = tables.reduce<[DataTable[], DataTable[]]>(
		([ordered, others], table) => {
			if (order.includes(table.name)) {
				ordered.push(table);
			} else {
				others.push(table);
			}
			return [ordered, others];
		},
		[[], []],
	);

	inOrder.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
	rest.sort((a, b) => a.name.localeCompare(b.name));
	return [...inOrder, ...rest];
}

export function LiveDatabaseProvider({
	children,
	onRemoteSourcesLoaded = () => {},
	stableTableOrder = [],
	alternateTableNames = {},
}: LiveDatabaseProviderProps) {
	const [tables, setTables] = useState<Record<TableId, DataTable>>({});
	const [isLoading, setIsLoading] = useState(false);
	const [remoteError, setRemoteError] = useState<RemoteErrorState | null>(null);
	const [remoteAttemptDone, setRemoteAttemptDone] = useState(false);
	const [refreshInterval, setRefreshInterval] = useState<number | null>(null);
	const [lastPulledAt, setLastPulledAt] = useState<Date | null>(null);
	const [dataUpdatedAt, setDataUpdatedAt] = useState<Date | null>(null);
	const onLoadedRef = useRef(onRemoteSourcesLoaded);
	const autoLoadStarted = useRef(false);
	onLoadedRef.current = onRemoteSourcesLoaded;
	const [mounted, setMounted] = useState(false);

	const loadFromRemote = useCallback(async () => {
		setRemoteError(null);
		setMounted(false);
		setIsLoading(true);
		setLastPulledAt(new Date());
		try {
			const res = await fetch(REMOTE_DB_API, { credentials: "include" });

			if (res.status === 401) {
				let body: RemoteApiErrorBody = {};
				try {
					body = (await res.json()) as RemoteApiErrorBody;
				} catch {
					/* ignore */
				}
				setRemoteError({
					kind: "session",
					title: "Session expired or not signed in",
					hint: body.hint ?? body.error,
				});
				setDataUpdatedAt(null);
				return;
			}

			if (res.status === 503) {
				let body: RemoteApiErrorBody = {};
				try {
					body = (await res.json()) as RemoteApiErrorBody;
				} catch {
					/* ignore */
				}
				setRemoteError({
					kind: "config",
					title:
						body.error ??
						"Remote database is not configured on this deployment.",
					missingConfig: body.missingConfig,
				});
				setDataUpdatedAt(null);
				return;
			}

			if (res.status === 502) {
				let body: RemoteApiErrorBody = {};
				try {
					body = (await res.json()) as RemoteApiErrorBody;
				} catch {
					/* ignore */
				}
				setRemoteError({
					kind: "github",
					title: body.error ?? "GitHub could not return that file.",
					githubStatus: body.githubStatus,
					detail: body.detail,
					request: body.request,
				});
				setDataUpdatedAt(null);
				return;
			}

			if (!res.ok) {
				let msg = `Request failed (${res.status})`;
				try {
					const j = (await res.json()) as RemoteApiErrorBody;
					if (j.error) msg = j.error;
				} catch {
					/* keep msg */
				}
				setRemoteError({ kind: "github", title: msg });
				setDataUpdatedAt(null);
				return;
			}

			const commitDateIso = res.headers.get("X-Remote-Db-Commit-Date");

			const blob = await res.blob();
			const dispo = res.headers.get("Content-Disposition");
			const match = dispo?.match(/filename="([^"]+)"/);
			const name = match?.[1] ?? "remote.sqlite";
			const file = new File([blob], name, { type: "application/octet-stream" });
			const parsed = await parseSQLite(file);
			if (parsed.length === 0) {
				setRemoteError({
					kind: "github",
					title: "Database opened but has no user tables",
					detail:
						"The file may be empty or only contain sqlite internal tables.",
				});
				setDataUpdatedAt(null);
				return;
			}
			const nextTables = parsed.reduce(
				(acc, table) => {
					acc[table.id] = table;
					return acc;
				},
				{} as Record<TableId, DataTable>,
			);
			const alternateNamedTables = Object.fromEntries(
				Object.entries(nextTables).map(([tableId, table]) => [
					tableId,
					{ ...table, name: alternateTableNames[tableId] ?? table.name },
				]),
			);
			setTables(alternateNamedTables);
			onLoadedRef.current(parsed);
			if (commitDateIso) {
				const d = new Date(commitDateIso);
				setDataUpdatedAt(Number.isNaN(d.getTime()) ? null : d);
			} else {
				setDataUpdatedAt(null);
			}
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			setRemoteError({
				kind: "network",
				title: "Could not reach the server",
				message:
					message ||
					"Network error. Make sure `npm run dev` is running (starts Vite + local API). Check .env.",
			});
			setDataUpdatedAt(null);
		} finally {
			setIsLoading(false);
			setRemoteAttemptDone(true);
			setMounted(true);
		}
	}, []);

	useEffect(() => {
		if (autoLoadStarted.current) return;
		autoLoadStarted.current = true;
		void loadFromRemote().then(() => setMounted(true));
	}, [loadFromRemote]);

	const retry = useCallback(() => {
		void loadFromRemote();
	}, [loadFromRemote]);

	useEffect(() => {
		if (refreshInterval === null) return;

		const interval = setInterval(() => {
			void loadFromRemote();
		}, refreshInterval);
		return () => clearInterval(interval);
	}, [loadFromRemote, refreshInterval]);

	const setTablePreferences = useCallback(
		(tableId: TableId, preferences: Partial<DataTablePreferences>) => {
			setTables((prev) => {
				const table = prev[tableId];
				if (!table) return prev;
				const merged: DataTablePreferences = {
					...table.preferences,
					...preferences,
				};
				if (dataTablePreferencesEqual(table.preferences, merged)) {
					return prev;
				}
				return {
					...prev,
					[tableId]: {
						...table,
						preferences: merged,
					},
				};
			});
		},
		[],
	);

	const stableTables = useMemo(() => {
		return sortTables(Object.values(tables), stableTableOrder);
	}, [tables]);

	const value: LiveDatabaseContextValue = {
		tables,
		stableTables,
		isLoading,
		remoteError,
		remoteAttemptDone,
		retry,
		setRefreshInterval,
		disableAutoRefresh: () => setRefreshInterval(null),
		refreshInterval,
		refresh: loadFromRemote,
		lastPulledAt,
		dataUpdatedAt,
		mounted,
		setTablePreferences,
	};

	if (!mounted) {
		return <LoadingDBPage />;
	}

	return (
		<LiveDatabaseContext.Provider value={value}>
			{children}
		</LiveDatabaseContext.Provider>
	);
}

export function useLiveDatabase(): LiveDatabaseContextValue {
	const ctx = useContext(LiveDatabaseContext);
	if (!ctx) {
		throw new Error(
			"useLiveDatabase must be used within a LiveDatabaseProvider",
		);
	}
	return ctx;
}
