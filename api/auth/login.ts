import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
	buildSetSessionCookie,
	signSession,
} from "../../lib/server/authSession";

export default async function handler(
	req: VercelRequest,
	res: VercelResponse,
): Promise<void> {
	try {
		if (req.method !== "POST") {
			res.status(405).json({ error: "Method not allowed" });
			return;
		}

		const secret = process.env.REMOTE_DB_FETCH_SECRET;
		if (!secret) {
			console.error("[auth/login] REMOTE_DB_FETCH_SECRET is not set");
			res.status(503).json({
				error: "REMOTE_DB_FETCH_SECRET is not set on the server",
				hint: "Set this env var in Vercel project settings (or .env locally), then redeploy.",
			});
			return;
		}

		let password: string | undefined;
		if (req.body == null) {
			res.status(400).json({
				error: "Missing request body",
				hint: "Send JSON with { \"password\": \"...\" }",
			});
			return;
		}
		if (typeof req.body === "string") {
			try {
				const parsed = JSON.parse(req.body) as { password?: string };
				password = parsed?.password;
			} catch {
				res.status(400).json({ error: "Invalid JSON body" });
				return;
			}
		} else if (typeof req.body === "object") {
			password = (req.body as { password?: string }).password;
		}

		if (typeof password !== "string" || !password) {
			res.status(400).json({
				error: "No password provided",
				hint: "Enter a password in the login form.",
			});
			return;
		}

		if (password !== secret) {
			res.status(401).json({ error: "Incorrect password" });
			return;
		}

		const token = signSession(secret);
		res.setHeader("Set-Cookie", buildSetSessionCookie(token));
		console.log("[auth/login] session created");
		res.status(200).json({ ok: true });
	} catch (err) {
		console.error("[auth/login] unexpected error:", err);
		res.status(500).json({
			error: "Internal server error in /api/auth/login",
			detail: err instanceof Error ? err.message : String(err),
		});
	}
}
