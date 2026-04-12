import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
	buildSetSessionCookie,
	signSession,
} from "../../lib/server/authSession";

export default async function handler(
	req: VercelRequest,
	res: VercelResponse,
): Promise<void> {
	if (req.method !== "POST") {
		res.status(405).json({ error: "Method not allowed" });
		return;
	}

	const secret = process.env.REMOTE_DB_FETCH_SECRET;
	if (!secret) {
		res
			.status(503)
			.json({ error: "REMOTE_DB_FETCH_SECRET is not set on the server" });
		return;
	}

	let password: string | undefined;
	try {
		if (req.body == null) {
			res.status(400).json({ error: "Expected JSON body with password" });
			return;
		}
		if (typeof req.body === "string") {
			const parsed = JSON.parse(req.body) as { password?: string };
			password = parsed?.password;
		} else if (typeof req.body === "object") {
			password = (req.body as { password?: string }).password;
		}
	} catch {
		res.status(400).json({ error: "Invalid JSON body" });
		return;
	}

	if (typeof password !== "string" || password !== secret) {
		res.status(401).json({ error: "Invalid password" });
		return;
	}

	const token = signSession(secret);
	res.setHeader("Set-Cookie", buildSetSessionCookie(token));
	res.status(200).json({ ok: true });
}
