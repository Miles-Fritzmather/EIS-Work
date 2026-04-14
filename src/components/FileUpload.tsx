import {
	AlertCircle,
	CloudDownload,
	Database,
	LogOut,
	Upload,
	WifiOff,
} from "lucide-react";
import { useCallback, useState } from "react";
import { useLiveDatabase } from "../providers/database";
import { signOutAndReload } from "../utils/signOut";
import { parseSQLite } from "../utils/sqlParser";
import type { DataTable } from "../utils/sqlTypes";

interface FileUploadProps {
	onDataLoaded: (sources: DataTable[]) => void;
}

export default function FileUpload({ onDataLoaded }: FileUploadProps) {
	const [isDragging, setIsDragging] = useState(false);
	const [localLoading, setLocalLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const {
		isLoading: remoteLoading,
		remoteError,
		remoteAttemptDone,
		retry,
	} = useLiveDatabase();

	const isLoading = remoteLoading || localLoading;

	const processFiles = useCallback(
		async (files: FileList | File[]) => {
			setError(null);
			setLocalLoading(true);
			const fileArray = Array.from(files);
			const allSources: DataTable[] = [];

			try {
				for (const file of fileArray) {
					const ext = file.name.split(".").pop()?.toLowerCase();
					if (ext === "db" || ext === "sqlite" || ext === "sqlite3") {
						allSources.push(...(await parseSQLite(file)));
					} else {
						throw new Error(
							`Unsupported file type: .${ext}. Use a SQLite database (.db, .sqlite, or .sqlite3).`,
						);
					}
				}
				if (allSources.length > 0) {
					onDataLoaded(allSources);
				} else {
					setError("No data tables found in the uploaded file(s).");
				}
			} catch (e) {
				setError(e instanceof Error ? e.message : "Failed to parse file.");
			} finally {
				setLocalLoading(false);
			}
		},
		[onDataLoaded],
	);

	const handleDrop = useCallback(
		(e: React.DragEvent) => {
			e.preventDefault();
			setIsDragging(false);
			processFiles(e.dataTransfer.files);
		},
		[processFiles],
	);

	const handleFileInput = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			if (e.target.files?.length) processFiles(e.target.files);
		},
		[processFiles],
	);

	const showFileUi = remoteAttemptDone && !isLoading;

	return (
		<div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 p-8">
			<div className="w-full max-w-xl relative">
				<button
					type="button"
					onClick={() => void signOutAndReload()}
					className="absolute -top-2 right-0 flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800"
				>
					<LogOut size={14} />
					Sign out
				</button>

				<div className="text-center mb-8 pt-6">
					<h1 className="text-3xl font-bold text-slate-800 mb-2">
						Data Explorer
					</h1>
					<p className="text-slate-500">
						{remoteAttemptDone
							? "Upload a SQLite database or load from the configured server"
							: "Loading your database\u2026"}
					</p>
				</div>

				{!remoteAttemptDone && isLoading && (
					<div className="flex flex-col items-center justify-center py-24 gap-3 text-slate-500">
						<div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
						<span className="text-sm font-medium">
							Fetching from server\u2026
						</span>
					</div>
				)}

				{showFileUi && (
					<>
						<label
							className={`flex flex-col items-center justify-center w-full h-64 border-2 border-dashed rounded-2xl cursor-pointer transition-all duration-200 ${
								isDragging
									? "border-blue-500 bg-blue-50"
									: "border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50"
							}`}
							onDragOver={(e) => {
								e.preventDefault();
								setIsDragging(true);
							}}
							onDragLeave={() => setIsDragging(false)}
							onDrop={handleDrop}
						>
							{isLoading ? (
								<div className="flex flex-col items-center gap-3 text-slate-500">
									<div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
									<span className="text-sm font-medium">Working\u2026</span>
								</div>
							) : (
								<div className="flex flex-col items-center gap-3 text-slate-400 pointer-events-none">
									<Upload
										size={40}
										strokeWidth={1.5}
										className={isDragging ? "text-blue-500" : ""}
									/>
									<div className="text-center">
										<span className="text-sm font-medium text-slate-600">
											Drop files here or{" "}
											<span className="text-blue-500">browse</span>
										</span>
										<p className="text-xs text-slate-400 mt-1">
											SQLite only: .db, .sqlite, .sqlite3
										</p>
									</div>
								</div>
							)}
							<input
								type="file"
								className="hidden"
								accept=".db,.sqlite,.sqlite3"
								multiple
								onChange={handleFileInput}
								disabled={isLoading}
							/>
						</label>

						{error && (
							<div className="mt-4 flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
								<AlertCircle size={16} className="shrink-0 mt-0.5" />
								<span>{error}</span>
							</div>
						)}

						<div className="mt-6 p-4 bg-white rounded-xl border border-slate-200 space-y-3">
							<p className="text-sm font-medium text-slate-700">
								Load from server again
							</p>
							<p className="text-xs text-slate-500">
								Uses your signed-in session (no password stored in the browser —
								only an HttpOnly cookie).
							</p>
							<button
								type="button"
								onClick={retry}
								disabled={isLoading}
								className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-800 rounded-lg hover:bg-slate-900 disabled:opacity-50"
							>
								<CloudDownload size={18} />
								Retry load from GitHub
							</button>

							{remoteError?.kind === "session" && (
								<div className="flex flex-col gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-950 text-sm">
									<p className="font-medium">{remoteError.title}</p>
									{remoteError.hint && (
										<p className="text-xs text-amber-900/80">
											{remoteError.hint}
										</p>
									)}
									<button
										type="button"
										onClick={() => void signOutAndReload()}
										className="text-xs font-semibold text-amber-900 underline-offset-2 hover:underline w-fit"
									>
										Sign out and return to login
									</button>
								</div>
							)}

							{remoteError?.kind === "config" && (
								<div className="flex items-start gap-2 p-3 bg-slate-100 border border-slate-200 rounded-lg text-slate-800 text-sm">
									<AlertCircle
										size={18}
										className="shrink-0 mt-0.5 text-slate-600"
									/>
									<div className="space-y-1 min-w-0">
										<p className="font-medium">{remoteError.title}</p>
										{remoteError.missingConfig &&
											remoteError.missingConfig.length > 0 && (
												<p className="text-xs text-slate-600">
													Missing env on Vercel:{" "}
													<code className="text-slate-800">
														{remoteError.missingConfig.join(", ")}
													</code>
												</p>
											)}
									</div>
								</div>
							)}

							{remoteError?.kind === "network" && (
								<div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-900 text-sm">
									<WifiOff size={18} className="shrink-0 mt-0.5 text-red-600" />
									<div className="space-y-1 min-w-0">
										<p className="font-medium">{remoteError.title}</p>
										<p className="text-xs text-red-800/90 leading-relaxed">
											{remoteError.message}
										</p>
									</div>
								</div>
							)}

							{remoteError?.kind === "github" && (
								<div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-900 text-sm">
									<AlertCircle
										size={18}
										className="shrink-0 mt-0.5 text-red-600"
									/>
									<div className="space-y-2 min-w-0 w-full">
										<p className="font-medium">
											{remoteError.title}
											{remoteError.githubStatus != null && (
												<span className="font-normal text-red-700">
													{" "}
													(HTTP {remoteError.githubStatus})
												</span>
											)}
										</p>
										{remoteError.request && (
											<div className="text-xs bg-white/60 border border-red-100 rounded-md p-2 font-mono text-red-950/90 break-all space-y-1">
												<p>
													<span className="text-red-700/80">
														Path in env (GITHUB_DB_FILE_PATH):
													</span>{" "}
													{remoteError.request.path}
												</p>
												<p>
													<span className="text-red-700/80">
														Encoded segments:
													</span>{" "}
													{remoteError.request.pathEncoded}
												</p>
												<p>
													<span className="text-red-700/80">
														GitHub API URL:
													</span>{" "}
													{remoteError.request.contentsApiUrl}
												</p>
											</div>
										)}
										{remoteError.detail && (
											<details className="text-xs">
												<summary className="cursor-pointer text-red-700 font-medium">
													GitHub response (truncated)
												</summary>
												<pre className="mt-2 p-2 bg-white/80 border border-red-100 rounded overflow-x-auto whitespace-pre-wrap break-words max-h-40">
													{remoteError.detail}
												</pre>
											</details>
										)}
									</div>
								</div>
							)}
						</div>

						<div className="mt-6 flex justify-center">
							<div className="flex items-center gap-3 p-4 bg-white rounded-xl border border-slate-200 max-w-md w-full">
								<div className="p-2 bg-purple-50 rounded-lg shrink-0">
									<Database size={22} className="text-purple-600" />
								</div>
								<div>
									<p className="text-sm font-medium text-slate-700">
										SQLite databases
									</p>
									<p className="text-xs text-slate-400">
										All user tables are opened as separate tabs (up to 50k rows
										per table).
									</p>
								</div>
							</div>
						</div>
					</>
				)}
			</div>
		</div>
	);
}
