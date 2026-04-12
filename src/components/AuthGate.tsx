import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import LoginPage from "./LoginPage";

const LazyApp = lazy(() => import("../App"));

type GateState = "loading" | "anon" | "authed" | "misconfigured" | "error";

interface ErrorInfo {
	title: string;
	detail?: string;
	hint?: string;
	httpStatus?: number;
}

export default function AuthGate() {
	const [state, setState] = useState<GateState>("loading");
	const [errorInfo, setErrorInfo] = useState<ErrorInfo | null>(null);

	const runCheck = useCallback(async () => {
		setState("loading");
		setErrorInfo(null);

		let res: Response;
		try {
			res = await fetch("/api/auth/check", { credentials: "include" });
		} catch (err) {
			const msg =
				err instanceof Error ? err.message : "Unknown network error";
			setErrorInfo({
				title: "Cannot reach the server",
				detail: msg,
				hint: 'If running locally, make sure `npm run dev` is running (it starts both Vite and the API). Check that your .env file exists and has REMOTE_DB_FETCH_SECRET set.',
			});
			setState("error");
			return;
		}

		if (res.ok) {
			setState("authed");
			return;
		}

		let body: Record<string, unknown> = {};
		try {
			body = (await res.json()) as Record<string, unknown>;
		} catch {
			try {
				const text = await res.text();
				if (text) body = { rawBody: text.slice(0, 500) };
			} catch {
				/* empty */
			}
		}

		if (res.status === 503) {
			setErrorInfo({
				title: String(body.error ?? "Server is not configured"),
				hint: String(
					body.hint ??
						"Set REMOTE_DB_FETCH_SECRET in Vercel env vars (or .env locally).",
				),
				httpStatus: 503,
			});
			setState("misconfigured");
			return;
		}

		if (res.status === 500) {
			setErrorInfo({
				title: "Server error during session check",
				detail: String(body.detail ?? body.error ?? "Unknown 500"),
				hint: "Check Vercel function logs or local terminal for details.",
				httpStatus: 500,
			});
			setState("error");
			return;
		}

		if (res.status === 401) {
			setState("anon");
			return;
		}

		setErrorInfo({
			title: `Unexpected response from /api/auth/check (HTTP ${res.status})`,
			detail: body.rawBody
				? String(body.rawBody)
				: JSON.stringify(body).slice(0, 300),
			hint: "This may indicate a deployment issue. Check that the API routes are deploying correctly.",
			httpStatus: res.status,
		});
		setState("error");
	}, []);

	useEffect(() => {
		void runCheck();
	}, [runCheck]);

	if (state === "loading") {
		return (
			<div className="min-h-screen bg-slate-950 flex items-center justify-center">
				<div className="w-9 h-9 border-2 border-slate-700 border-t-slate-200 rounded-full animate-spin" />
			</div>
		);
	}

	if (state === "error" || state === "misconfigured") {
		return (
			<LoginPage
				onAuthed={() => setState("authed")}
				serverError={errorInfo}
				onRetryCheck={runCheck}
			/>
		);
	}

	if (state === "anon") {
		return (
			<LoginPage
				onAuthed={() => setState("authed")}
				serverError={null}
				onRetryCheck={runCheck}
			/>
		);
	}

	return (
		<Suspense
			fallback={
				<div className="min-h-screen bg-slate-950 flex items-center justify-center">
					<div className="w-9 h-9 border-2 border-slate-700 border-t-slate-200 rounded-full animate-spin" />
				</div>
			}
		>
			<LazyApp />
		</Suspense>
	);
}
