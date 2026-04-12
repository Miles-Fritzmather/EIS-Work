import {
	AlertCircle,
	AlertTriangle,
	ChevronDown,
	Lock,
	RefreshCw,
	ServerCrash,
	WifiOff,
} from "lucide-react";
import { useCallback, useState } from "react";

interface ServerError {
	title: string;
	detail?: string;
	hint?: string;
	httpStatus?: number;
}

interface LoginError {
	kind: "wrong_password" | "network" | "server" | "unexpected";
	title: string;
	detail?: string;
	hint?: string;
	httpStatus?: number;
	responseBody?: string;
}

interface LoginPageProps {
	onAuthed: () => void;
	serverError: ServerError | null;
	onRetryCheck: () => void;
}

export default function LoginPage({
	onAuthed,
	serverError,
	onRetryCheck,
}: LoginPageProps) {
	const [password, setPassword] = useState("");
	const [loginError, setLoginError] = useState<LoginError | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const submit = useCallback(async () => {
		setLoginError(null);
		setSubmitting(true);
		try {
			let res: Response;
			try {
				res = await fetch("/api/auth/login", {
					method: "POST",
					credentials: "include",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ password }),
				});
			} catch (err) {
				const msg =
					err instanceof Error ? err.message : "Network failure";
				setLoginError({
					kind: "network",
					title: "Cannot reach the server",
					detail: msg,
					hint: 'Make sure `npm run dev` is running locally, or check that the Vercel deployment is healthy.',
				});
				return;
			}

			if (res.ok) {
				setPassword("");
				onAuthed();
				return;
			}

			let body: Record<string, unknown> = {};
			let rawText = "";
			try {
				rawText = await res.text();
				body = JSON.parse(rawText) as Record<string, unknown>;
			} catch {
				body = { rawBody: rawText.slice(0, 500) };
			}

			if (res.status === 401) {
				setLoginError({
					kind: "wrong_password",
					title: "Incorrect password",
					hint: "Check that the password matches REMOTE_DB_FETCH_SECRET on the server.",
				});
				return;
			}

			if (res.status === 503) {
				setLoginError({
					kind: "server",
					title: String(body.error ?? "Server not configured"),
					hint: String(
						body.hint ??
							"REMOTE_DB_FETCH_SECRET must be set on the server.",
					),
					httpStatus: 503,
				});
				return;
			}

			if (res.status === 500) {
				setLoginError({
					kind: "server",
					title: "Server error during login",
					detail: String(body.detail ?? body.error ?? "Unknown"),
					hint: "Check the server logs (Vercel function logs or local terminal).",
					httpStatus: 500,
					responseBody: rawText.slice(0, 1000),
				});
				return;
			}

			setLoginError({
				kind: "unexpected",
				title: `Unexpected response (HTTP ${res.status})`,
				detail: String(body.error ?? ""),
				hint: "The API may not be deployed correctly. Check Vercel deployment status.",
				httpStatus: res.status,
				responseBody: rawText.slice(0, 1000),
			});
		} finally {
			setSubmitting(false);
		}
	}, [onAuthed, password]);

	return (
		<div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6">
			<div className="w-full max-w-sm">
				<div className="mb-10 text-center">
					<div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800 border border-slate-700 shadow-lg">
						<Lock
							className="text-slate-200"
							size={28}
							strokeWidth={1.75}
						/>
					</div>
					<h1 className="text-xl font-semibold tracking-tight text-slate-100">
						Data Explorer
					</h1>
					<p className="mt-2 text-sm text-slate-500">
						Enter the deployment password to continue.
					</p>
				</div>

				{serverError && (
					<ServerErrorBanner
						error={serverError}
						onRetry={onRetryCheck}
					/>
				)}

				<form
					className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl backdrop-blur"
					onSubmit={(e) => {
						e.preventDefault();
						void submit();
					}}
				>
					<label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-2">
						Password
					</label>
					<input
						type="password"
						autoComplete="current-password"
						autoFocus
						value={password}
						onChange={(e) => setPassword(e.target.value)}
						disabled={submitting}
						className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/50"
						placeholder="••••••••"
					/>

					{loginError && <LoginErrorDisplay error={loginError} />}

					<button
						type="submit"
						disabled={submitting || !password}
						className="mt-5 w-full rounded-xl bg-slate-100 py-3 text-sm font-semibold text-slate-950 hover:bg-white disabled:opacity-40 disabled:hover:bg-slate-100 transition-colors"
					>
						{submitting ? "Signing in…" : "Continue"}
					</button>
				</form>
			</div>
		</div>
	);
}

function ServerErrorBanner({
	error,
	onRetry,
}: { error: ServerError; onRetry: () => void }) {
	const isConfig = error.httpStatus === 503;
	const isNetwork = !error.httpStatus;
	const Icon = isNetwork ? WifiOff : isConfig ? AlertTriangle : ServerCrash;
	const borderColor = isConfig
		? "border-amber-500/40"
		: "border-red-500/40";
	const bgColor = isConfig ? "bg-amber-950/40" : "bg-red-950/40";
	const iconColor = isConfig ? "text-amber-400" : "text-red-400";
	const titleColor = isConfig ? "text-amber-100" : "text-red-100";

	return (
		<div
			className={`mb-4 rounded-2xl border ${borderColor} ${bgColor} p-4 space-y-2`}
		>
			<div className="flex gap-3">
				<Icon className={`shrink-0 mt-0.5 ${iconColor}`} size={20} />
				<div className="space-y-1.5 min-w-0">
					<p className={`text-sm font-semibold ${titleColor}`}>
						{error.title}
						{error.httpStatus && (
							<span className="font-normal opacity-60 ml-1.5">
								(HTTP {error.httpStatus})
							</span>
						)}
					</p>
					{error.detail && (
						<p className="text-xs text-slate-300/80 leading-relaxed break-words">
							{error.detail}
						</p>
					)}
					{error.hint && (
						<p className="text-xs text-slate-400/80 leading-relaxed">
							{error.hint}
						</p>
					)}
				</div>
			</div>
			<button
				type="button"
				onClick={onRetry}
				className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 mt-1"
			>
				<RefreshCw size={12} />
				Retry connection
			</button>
		</div>
	);
}

function LoginErrorDisplay({ error }: { error: LoginError }) {
	const isPassword = error.kind === "wrong_password";
	const isNetwork = error.kind === "network";
	const Icon = isNetwork ? WifiOff : isPassword ? AlertCircle : ServerCrash;
	const color = isPassword
		? "text-red-400"
		: isNetwork
			? "text-amber-400"
			: "text-red-400";

	return (
		<div className="mt-4 space-y-2">
			<div className={`flex items-start gap-2 ${color}`}>
				<Icon size={16} className="shrink-0 mt-0.5" />
				<div className="space-y-1 min-w-0">
					<p className="text-sm font-medium">{error.title}</p>
					{error.detail && (
						<p className="text-xs opacity-80 break-words">
							{error.detail}
						</p>
					)}
					{error.hint && (
						<p className="text-xs text-slate-500 leading-relaxed">
							{error.hint}
						</p>
					)}
				</div>
			</div>

			{error.responseBody && (
				<details className="text-xs">
					<summary className="cursor-pointer text-slate-500 hover:text-slate-400 flex items-center gap-1">
						<ChevronDown size={12} />
						Raw server response
					</summary>
					<pre className="mt-1.5 p-2 bg-slate-950 border border-slate-800 rounded-lg overflow-x-auto whitespace-pre-wrap break-words max-h-32 text-slate-400 text-[11px]">
						{error.responseBody}
					</pre>
				</details>
			)}
		</div>
	);
}
