import react from "@vitejs/plugin-react";
import { config as dotenvConfig } from "dotenv";
import { existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";

/**
 * Vite plugin that serves the Vercel-style `/api/*` handlers during local dev.
 * - Loads `.env` / `.env.local` into process.env so handlers see the same vars as Vercel.
 * - Uses `server.ssrLoadModule` so handler TypeScript is compiled by Vite on the fly.
 * - Shims VercelRequest/VercelResponse onto Node's IncomingMessage/ServerResponse.
 */
function localApiPlugin(): Plugin {
	const routes: Record<string, string> = {
		"/api/auth/login": "/api/auth/login.ts",
		"/api/auth/check": "/api/auth/check.ts",
		"/api/auth/logout": "/api/auth/logout.ts",
		"/api/remote-db": "/api/remote-db.ts",
	};

	let vite: ViteDevServer;

	return {
		name: "local-api",
		configureServer(srv) {
			vite = srv;

			const root = srv.config.root;
			const envFile = resolve(root, ".env");
			const localFile = resolve(root, ".env.local");
			if (existsSync(envFile)) dotenvConfig({ path: envFile });
			if (existsSync(localFile))
				dotenvConfig({ path: localFile, override: true });

			srv.middlewares.use(
				(req: IncomingMessage, res: ServerResponse, next: () => void) => {
					const url = req.url ?? "";
					if (!url.startsWith("/api/")) return next();
					handleApiRequest(url, req, res).catch((err) => {
						console.error("[local-api] uncaught:", err);
						if (!res.headersSent) {
							res.writeHead(500, {
								"Content-Type": "application/json",
							});
						}
						res.end(
							JSON.stringify({
								error: "Internal server error (local dev)",
								detail: err instanceof Error ? err.message : String(err),
							}),
						);
					});
				},
			);
		},
	};

	async function handleApiRequest(
		url: string,
		req: IncomingMessage,
		res: ServerResponse,
	) {
		const path = url.split("?")[0];
		const handlerFile = routes[path];

		if (!handlerFile) {
			res.writeHead(404, { "Content-Type": "application/json" });
			res.end(JSON.stringify({ error: `No API route: ${path}` }));
			return;
		}

		let body: unknown;
		if (req.method === "POST") {
			body = await new Promise<unknown>((resolve) => {
				let data = "";
				req.on("data", (chunk: Buffer) => (data += chunk.toString()));
				req.on("end", () => {
					try {
						resolve(JSON.parse(data));
					} catch {
						resolve(data || undefined);
					}
				});
			});
		}

		// Shim VercelRequest fields
		const shimReq = Object.assign(req, {
			body,
			query: Object.fromEntries(new URL(url, "http://localhost").searchParams),
			cookies: {},
		});

		// Shim VercelResponse methods
		let statusCode = 200;
		const origSetHeader = res.setHeader.bind(res);

		Object.assign(res, {
			status(code: number) {
				statusCode = code;
				return res;
			},
			json(data: unknown) {
				origSetHeader("Content-Type", "application/json");
				res.writeHead(statusCode);
				res.end(JSON.stringify(data));
			},
			send(data: unknown) {
				if (!res.headersSent) res.writeHead(statusCode);
				res.end(Buffer.isBuffer(data) ? data : String(data));
			},
		});

		const mod = await vite.ssrLoadModule(handlerFile);
		await mod.default(shimReq, res);
	}
}

export default defineConfig({
	plugins: [react(), localApiPlugin()],
	base: "/",
	server: { port: 3000 },
	preview: { port: 3000 },
});
