import type { VercelRequest, VercelResponse } from "@vercel/node";
import { buildClearSessionCookie } from "../../lib/server/authSession";

export default function handler(req: VercelRequest, res: VercelResponse): void {
	try {
		if (req.method !== "POST") {
			res.status(405).json({ error: "Method not allowed" });
			return;
		}

		res.setHeader("Set-Cookie", buildClearSessionCookie());
		res.status(200).json({ ok: true });
	} catch (err) {
		console.error("[auth/logout] unexpected error:", err);
		res.status(500).json({
			error: "Internal server error in /api/auth/logout",
			detail: err instanceof Error ? err.message : String(err),
		});
	}
}
