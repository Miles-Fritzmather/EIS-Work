import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

export type RemoteApiErrorBody = {
	error?: string;
	code?: string;
	hint?: string;
	detail?: string;
	githubStatus?: number;
	missingConfig?: string[];
	request?: {
		owner: string;
		repo: string;
		path: string;
		pathEncoded: string;
		contentsApiUrl: string;
	};
};

export type RemoteErrorState =
	| {
			kind: "session";
			title: string;
			hint?: string;
	  }
	| {
			kind: "config";
			title: string;
			missingConfig?: string[];
	  }
	| {
			kind: "github";
			title: string;
			githubStatus?: number;
			detail?: string;
			request?: RemoteApiErrorBody["request"];
	  }
	| {
			kind: "network";
			title: string;
			message: string;
	  };

export const TABLE_VIEWS = ["table", "analytics"] as const;
export type PageView = (typeof TABLE_VIEWS)[number];

/** Theme preference persisted across reloads (Tailwind `class` dark mode). */
export type PreferredLuminosity = "system" | "dark" | "light";

/**
 * Simple way of expanding an object type one layer so it shows its children's contents
 */
export type ExpandOut<T> = T extends infer R ? { [K in keyof R]: R[K] } : never;
