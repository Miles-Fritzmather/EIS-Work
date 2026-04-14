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
