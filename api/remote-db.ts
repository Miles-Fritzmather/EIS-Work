import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
	readCookie,
	SESSION_COOKIE_NAME,
	verifySessionToken,
} from "./_lib/authSession.js";

function segments(path: string): string {
	return path
		.split("/")
		.filter(Boolean)
		.map((s) => encodeURIComponent(s))
		.join("/");
}

export default async function handler(
	req: VercelRequest,
	res: VercelResponse,
): Promise<void> {
	try {
		if (req.method !== "GET") {
			res.status(405).json({ error: "Method not allowed" });
			return;
		}

		const sharedSecret = process.env.REMOTE_DB_FETCH_SECRET;
		if (!sharedSecret) {
			res.status(503).json({
				error: "REMOTE_DB_FETCH_SECRET is not set",
				missingConfig: ["REMOTE_DB_FETCH_SECRET"],
			});
			return;
		}

		const rawCookie = readCookie(req.headers.cookie, SESSION_COOKIE_NAME);
		const cookieToken = rawCookie
			? decodeURIComponent(rawCookie)
			: undefined;
		const sessionOk = verifySessionToken(cookieToken, sharedSecret);
		const bearer = req.headers.authorization?.startsWith("Bearer ")
			? req.headers.authorization.slice(7)
			: undefined;
		const bearerOk = bearer === sharedSecret;

		if (!sessionOk && !bearerOk) {
			res.status(401).json({
				error: "Not signed in or session expired",
				code: "AUTH_REQUIRED",
				hint: "Sign in again from the login page.",
			});
			return;
		}

		const token = process.env.GITHUB_TOKEN;
		const owner = process.env.GITHUB_REPO_OWNER?.trim();
		const repo = process.env.GITHUB_REPO_NAME?.trim();
		const filePath = process.env.GITHUB_DB_FILE_PATH?.trim();

		if (!token || !owner || !repo || !filePath) {
			const missingConfig: string[] = [];
			if (!token) missingConfig.push("GITHUB_TOKEN");
			if (!owner) missingConfig.push("GITHUB_REPO_OWNER");
			if (!repo) missingConfig.push("GITHUB_REPO_NAME");
			if (!filePath) missingConfig.push("GITHUB_DB_FILE_PATH");
			res.status(503).json({
				error: "Remote database fetch is not configured",
				missingConfig,
				hint: `Set these env vars: ${missingConfig.join(", ")}`,
			});
			return;
		}

		const pathEncoded = segments(filePath);
		const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${pathEncoded}`;
		const commitsUrl = `https://api.github.com/repos/${owner}/${repo}/commits?per_page=1&path=${encodeURIComponent(filePath)}`;

		const ghHeaders = {
			Authorization: `Bearer ${token}`,
			"User-Agent": "data-visualizer-vercel",
			"X-GitHub-Api-Version": "2022-11-28",
		} as const;

		console.log("[remote-db] fetching", {
			owner,
			repo,
			pathFromEnv: filePath,
			pathEncoded,
			contentsApiUrl: apiUrl,
			commitsUrl,
		});

		const [ghRes, commitsRes] = await Promise.all([
			fetch(apiUrl, {
				headers: {
					...ghHeaders,
					Accept: "application/vnd.github.raw",
				},
			}),
			fetch(commitsUrl, {
				headers: {
					...ghHeaders,
					Accept: "application/vnd.github+json",
				},
			}),
		]);

		if (!ghRes.ok) {
			const detail = (await ghRes.text()).slice(0, 800);
			console.log("[remote-db] GitHub error", {
				githubStatus: ghRes.status,
				contentsApiUrl: apiUrl,
				detailPreview: detail.slice(0, 200),
			});
			res.status(502).json({
				error: "Could not read file from GitHub",
				githubStatus: ghRes.status,
				detail,
				request: {
					owner,
					repo,
					path: filePath,
					pathEncoded,
					contentsApiUrl: apiUrl,
				},
			});
			return;
		}

		const buf = Buffer.from(await ghRes.arrayBuffer());
		const baseName =
			filePath.split("/").filter(Boolean).pop() ?? "remote.sqlite";

		if (commitsRes.ok) {
			try {
				const commits = (await commitsRes.json()) as Array<{
					commit?: { committer?: { date?: string } };
				}>;
				const iso = commits[0]?.commit?.committer?.date;
				if (iso) {
					res.setHeader("X-Remote-Db-Commit-Date", iso);
				}
			} catch {
				/* omit header if parse fails */
			}
		} else {
			console.log("[remote-db] commits lookup failed (non-fatal)", {
				status: commitsRes.status,
				commitsUrl,
			});
		}

		console.log("[remote-db] OK", {
			owner,
			repo,
			pathFromEnv: filePath,
			contentsApiUrl: apiUrl,
			bytes: buf.length,
		});

		res.setHeader("Content-Type", "application/octet-stream");
		res.setHeader(
			"Content-Disposition",
			`attachment; filename="${baseName.replace(/"/g, "")}"`,
		);
		res.setHeader("Cache-Control", "private, no-store");
		res.status(200).send(buf);
	} catch (err) {
		console.error("[remote-db] unexpected error:", err);
		res.status(500).json({
			error: "Internal server error in /api/remote-db",
			detail: err instanceof Error ? err.message : String(err),
		});
	}
}
