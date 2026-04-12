import { AlertCircle, Lock } from "lucide-react";
import { useCallback, useState } from "react";

interface LoginPageProps {
	onAuthed: () => void;
	/** When auth env is missing on the server */
	configError: string | null;
}

export default function LoginPage({ onAuthed, configError }: LoginPageProps) {
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	const submit = useCallback(async () => {
		if (configError) return;
		setError(null);
		setSubmitting(true);
		try {
			const res = await fetch("/api/auth/login", {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ password }),
			});
			if (res.ok) {
				setPassword("");
				onAuthed();
				return;
			}
			if (res.status === 401) {
				setError("Incorrect password.");
				return;
			}
			let msg = `Could not sign in (${res.status})`;
			try {
				const j = (await res.json()) as { error?: string };
				if (j.error) msg = j.error;
			} catch {
				/* keep msg */
			}
			setError(msg);
		} catch {
			setError(
				"Network error. If you use local Vite, run `vercel dev` so /api routes work.",
			);
		} finally {
			setSubmitting(false);
		}
	}, [configError, onAuthed, password]);

	if (configError) {
		return (
			<div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-slate-200">
				<div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-amber-950/40 p-6 flex gap-3">
					<AlertCircle className="shrink-0 text-amber-400" size={22} />
					<div className="text-sm space-y-2">
						<p className="font-semibold text-amber-100">
							Deployment misconfigured
						</p>
						<p className="text-amber-100/80 leading-relaxed">{configError}</p>
						<p className="text-xs text-amber-200/60">
							Set{" "}
							<code className="text-amber-100/90">REMOTE_DB_FETCH_SECRET</code>{" "}
							in Vercel environment variables, then redeploy.
						</p>
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6">
			<div className="w-full max-w-sm">
				<div className="mb-10 text-center">
					<div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800 border border-slate-700 shadow-lg">
						<Lock className="text-slate-200" size={28} strokeWidth={1.75} />
					</div>
					<h1 className="text-xl font-semibold tracking-tight text-slate-100">
						Data Explorer
					</h1>
					<p className="mt-2 text-sm text-slate-500">
						Enter the deployment password to continue.
					</p>
				</div>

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
						value={password}
						onChange={(e) => setPassword(e.target.value)}
						disabled={submitting}
						className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500/50"
						placeholder="••••••••"
					/>
					{error && (
						<p className="mt-3 text-sm text-red-400 flex items-start gap-2">
							<AlertCircle size={16} className="shrink-0 mt-0.5" />
							{error}
						</p>
					)}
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
