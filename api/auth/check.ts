import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
	readCookie,
	SESSION_COOKIE_NAME,
	verifySessionToken,
} from "../../lib/server/authSession";

export default function handler(req: VercelRequest, res: VercelResponse): void {
	try {
		if (req.method !== "GET") {
			res.status(405).json({ error: "Method not allowed" });
			return;
		}

		const secret = process.env.REMOTE_DB_FETCH_SECRET;
		if (!secret) {
			console.error("[auth/check] REMOTE_DB_FETCH_SECRET is not set");
			res.status(503).json({
				error: "REMOTE_DB_FETCH_SECRET is not set on the server",
				hint: "Set this env var in Vercel project settings (or .env locally), then redeploy.",
			});
			return;
		}

		const raw = readCookie(req.headers.cookie, SESSION_COOKIE_NAME);
		const token = raw ? decodeURIComponent(raw) : undefined;

		if (verifySessionToken(token, secret)) {
			res.status(200).json({ ok: true });
			return;
		}

		res.status(401).json({
			ok: false,
			error: token ? "Session expired or invalid" : "Not signed in",
		});
	} catch (err) {
		console.error("[auth/check] unexpected error:", err);
		res.status(500).json({
			error: "Internal server error in /api/auth/check",
			detail: err instanceof Error ? err.message : String(err),
		});
	}
}
