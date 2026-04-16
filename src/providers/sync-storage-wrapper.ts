import type { PreferredLuminosity } from "../utils/general-types";
import type { DataTablePreferences } from "../utils/sqlTypes";

/**
 * Persisted UI state for the data explorer (survives full page reload).
 * Tab-related fields use SQLite **table names** because `TableId` is regenerated on each remote fetch.
 */
export interface IOptionsStore {
	luminosity: PreferredLuminosity;
	closedTableNames: string[];
	/** Visible tab order; `null` means “use default order from DB provider”. */
	tabOrderByTableName: string[] | null;
	tablePreferencesByTableName: Record<string, DataTablePreferences>;
	lastActiveTableName: string | null;
}

const defaultOptions: IOptionsStore = {
	luminosity: "system",
	closedTableNames: [],
	tabOrderByTableName: null,
	tablePreferencesByTableName: {},
	lastActiveTableName: null,
};

type StorageKey = keyof IOptionsStore;

const syncStorage =
	typeof chrome !== "undefined" && chrome.storage?.sync
		? chrome.storage.sync
		: null;

const readLocalStorage = <T>(key: string): T | undefined => {
	if (typeof localStorage === "undefined") {
		return undefined;
	}

	const raw = localStorage.getItem(key);
	if (!raw) {
		return undefined;
	}

	try {
		return JSON.parse(raw) as T;
	} catch {
		return undefined;
	}
};

const writeLocalStorage = (key: string, value: unknown) => {
	if (typeof localStorage === "undefined") {
		return;
	}

	localStorage.setItem(key, JSON.stringify(value));
};

const readSyncStorage = async <T>(key: string): Promise<T | undefined> => {
	if (!syncStorage) {
		return readLocalStorage<T>(key);
	}

	return await new Promise((resolve, reject) => {
		syncStorage.get(key, (result) => {
			const error = chrome.runtime?.lastError;
			if (error) {
				reject(error);
				return;
			}
			resolve(result[key] as T | undefined);
		});
	});
};

const writeSyncStorage = async (key: string, value: unknown) => {
	if (!syncStorage) {
		writeLocalStorage(key, value);
		return;
	}

	return await new Promise<void>((resolve, reject) => {
		syncStorage.set({ [key]: value }, () => {
			const error = chrome.runtime?.lastError;
			if (error) {
				reject(error);
				return;
			}
			resolve();
		});
	});
};

export const OptionsStore = {
	async get<K extends StorageKey>(key: K): Promise<IOptionsStore[K]> {
		const stored = await readSyncStorage<IOptionsStore[K]>(key);
		if (stored === undefined) {
			return defaultOptions[key];
		}
		return stored;
	},
	async set<K extends StorageKey>(key: K, value: IOptionsStore[K]) {
		await writeSyncStorage(key, value);
	},
};

/** `undefined` only when the key has never been written (distinguishes from stored `[]`). */
export async function readClosedTableNamesRaw(): Promise<string[] | undefined> {
	return readSyncStorage<string[]>("closedTableNames");
}

export async function seedClosedTableNamesIfAbsent(
	names: string[],
): Promise<string[]> {
	const raw = await readClosedTableNamesRaw();
	if (raw !== undefined) return raw;
	if (names.length === 0) return [];
	await writeSyncStorage("closedTableNames", names);
	return names;
}

export const initSettings = async () =>
	({
		luminosity: await OptionsStore.get("luminosity"),
		closedTableNames: await OptionsStore.get("closedTableNames"),
		tabOrderByTableName: await OptionsStore.get("tabOrderByTableName"),
		tablePreferencesByTableName: await OptionsStore.get(
			"tablePreferencesByTableName",
		),
		lastActiveTableName: await OptionsStore.get("lastActiveTableName"),
	}) satisfies IOptionsStore;
