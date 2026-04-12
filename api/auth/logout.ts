import type { VercelRequest, VercelResponse } from "@vercel/node";
import { buildClearSessionCookie } from "../../lib/server/authSession";

export default function handler(req: VercelRequest, res: VercelResponse): void {
	if (req.method !== "POST") {
		res.status(405).json({ error: "Method not allowed" });
		return;
	}

	res.setHeader("Set-Cookie", buildClearSessionCookie());
	res.status(200).json({ ok: true });
}
