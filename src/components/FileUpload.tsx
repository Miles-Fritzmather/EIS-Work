import { useCallback, useState } from 'react';
import { Upload, Database, AlertCircle, CloudDownload, KeyRound, WifiOff } from 'lucide-react';
import { DataSource } from '../types';
import { parseSQLite } from '../utils/sqlParser';

const REMOTE_DB_API = '/api/remote-db';

interface FileUploadProps {
  onDataLoaded: (sources: DataSource[]) => void;
}

type RemoteApiErrorBody = {
  error?: string;
  code?: 'KEY_REQUIRED' | 'KEY_INVALID';
  hint?: string;
  detail?: string;
  githubStatus?: number;
  missingConfig?: string[];
  request?: {
    owner: string;
    repo: string;
    path: string;
    pathEncoded: string;
    contentsApiUrl: string;
  };
};

type RemoteErrorState =
  | {
      kind: 'auth';
      title: string;
      hint?: string;
    }
  | {
      kind: 'config';
      title: string;
      missingConfig?: string[];
    }
  | {
      kind: 'github';
      title: string;
      githubStatus?: number;
      detail?: string;
      request?: RemoteApiErrorBody['request'];
    }
  | {
      kind: 'network';
      title: string;
      message: string;
    };

export default function FileUpload({ onDataLoaded }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remoteError, setRemoteError] = useState<RemoteErrorState | null>(null);
  const [remoteAccessKey, setRemoteAccessKey] = useState('');

  const processFiles = useCallback(async (files: FileList | File[]) => {
    setError(null);
    setRemoteError(null);
    setIsLoading(true);
    const fileArray = Array.from(files);
    const allSources: DataSource[] = [];

    try {
      for (const file of fileArray) {
        const ext = file.name.split('.').pop()?.toLowerCase();
        if (ext === 'db' || ext === 'sqlite' || ext === 'sqlite3') {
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
        setError('No data tables found in the uploaded file(s).');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to parse file.');
    } finally {
      setIsLoading(false);
    }
  }, [onDataLoaded]);

  const loadFromVercelRemote = useCallback(async () => {
    setError(null);
    setRemoteError(null);
    setIsLoading(true);
    try {
      const headers: HeadersInit = {};
      if (remoteAccessKey.trim()) {
        headers.Authorization = `Bearer ${remoteAccessKey.trim()}`;
      }
      const res = await fetch(REMOTE_DB_API, { headers });

      if (res.status === 401) {
        let body: RemoteApiErrorBody = {};
        try {
          body = (await res.json()) as RemoteApiErrorBody;
        } catch {
          /* ignore */
        }
        setRemoteError({
          kind: 'auth',
          title:
            body.code === 'KEY_INVALID'
              ? 'Wrong access key'
              : 'Access key required',
          hint: body.hint ?? body.error,
        });
        return;
      }

      if (res.status === 503) {
        let body: RemoteApiErrorBody = {};
        try {
          body = (await res.json()) as RemoteApiErrorBody;
        } catch {
          /* ignore */
        }
        setRemoteError({
          kind: 'config',
          title: body.error ?? 'Remote database is not configured on this deployment.',
          missingConfig: body.missingConfig,
        });
        return;
      }

      if (res.status === 502) {
        let body: RemoteApiErrorBody = {};
        try {
          body = (await res.json()) as RemoteApiErrorBody;
        } catch {
          /* ignore */
        }
        setRemoteError({
          kind: 'github',
          title: body.error ?? 'GitHub could not return that file.',
          githubStatus: body.githubStatus,
          detail: body.detail,
          request: body.request,
        });
        return;
      }

      if (!res.ok) {
        let msg = `Request failed (${res.status})`;
        try {
          const j = (await res.json()) as RemoteApiErrorBody;
          if (j.error) msg = j.error;
        } catch {
          /* keep msg */
        }
        setRemoteError({ kind: 'github', title: msg });
        return;
      }

      const blob = await res.blob();
      const dispo = res.headers.get('Content-Disposition');
      const match = dispo?.match(/filename="([^"]+)"/);
      const name = match?.[1] ?? 'remote.sqlite';
      const file = new File([blob], name, { type: 'application/octet-stream' });
      const sources = await parseSQLite(file);
      if (sources.length === 0) {
        setRemoteError({
          kind: 'github',
          title: 'Database opened but has no user tables',
          detail: 'The file may be empty or only contain sqlite internal tables.',
        });
        return;
      }
      onDataLoaded(sources);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setRemoteError({
        kind: 'network',
        title: 'Could not reach the server',
        message:
          message || 'Network error. If you use `npm run dev`, run `vercel dev` so /api routes exist.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [onDataLoaded, remoteAccessKey]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    processFiles(e.dataTransfer.files);
  }, [processFiles]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) processFiles(e.target.files);
  }, [processFiles]);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-50 p-8">
      <div className="w-full max-w-xl">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Data Explorer</h1>
          <p className="text-slate-500">Upload a SQLite database to get started</p>
        </div>

        <label
          className={`flex flex-col items-center justify-center w-full h-64 border-2 border-dashed rounded-2xl cursor-pointer transition-all duration-200 ${
            isDragging
              ? 'border-blue-500 bg-blue-50'
              : 'border-slate-300 bg-white hover:border-blue-400 hover:bg-slate-50'
          }`}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          {isLoading ? (
            <div className="flex flex-col items-center gap-3 text-slate-500">
              <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-sm font-medium">Parsing file...</span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 text-slate-400 pointer-events-none">
              <Upload size={40} strokeWidth={1.5} className={isDragging ? 'text-blue-500' : ''} />
              <div className="text-center">
                <span className="text-sm font-medium text-slate-600">
                  Drop files here or <span className="text-blue-500">browse</span>
                </span>
                <p className="text-xs text-slate-400 mt-1">SQLite only: .db, .sqlite, .sqlite3</p>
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
          <p className="text-sm font-medium text-slate-700">Load from private GitHub (via Vercel)</p>
          <p className="text-xs text-slate-500">
            The GitHub token stays on the server. If you set <code className="text-slate-600">REMOTE_DB_FETCH_SECRET</code> in
            Vercel, enter the same value here.
          </p>
          <input
            type="password"
            autoComplete="off"
            placeholder="Access key (only if configured on Vercel)"
            value={remoteAccessKey}
            onChange={(e) => setRemoteAccessKey(e.target.value)}
            disabled={isLoading}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
          <button
            type="button"
            onClick={() => void loadFromVercelRemote()}
            disabled={isLoading}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-800 rounded-lg hover:bg-slate-900 disabled:opacity-50"
          >
            <CloudDownload size={18} />
            Load configured remote database
          </button>

          {remoteError?.kind === 'auth' && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-950 text-sm">
              <KeyRound size={18} className="shrink-0 mt-0.5 text-amber-700" />
              <div className="space-y-1 min-w-0">
                <p className="font-medium">{remoteError.title}</p>
                {remoteError.hint && <p className="text-amber-900/80 text-xs leading-relaxed">{remoteError.hint}</p>}
              </div>
            </div>
          )}

          {remoteError?.kind === 'config' && (
            <div className="flex items-start gap-2 p-3 bg-slate-100 border border-slate-200 rounded-lg text-slate-800 text-sm">
              <AlertCircle size={18} className="shrink-0 mt-0.5 text-slate-600" />
              <div className="space-y-1 min-w-0">
                <p className="font-medium">{remoteError.title}</p>
                {remoteError.missingConfig && remoteError.missingConfig.length > 0 && (
                  <p className="text-xs text-slate-600">
                    Missing env on Vercel:{' '}
                    <code className="text-slate-800">{remoteError.missingConfig.join(', ')}</code>
                  </p>
                )}
              </div>
            </div>
          )}

          {remoteError?.kind === 'network' && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-900 text-sm">
              <WifiOff size={18} className="shrink-0 mt-0.5 text-red-600" />
              <div className="space-y-1 min-w-0">
                <p className="font-medium">{remoteError.title}</p>
                <p className="text-xs text-red-800/90 leading-relaxed">{remoteError.message}</p>
              </div>
            </div>
          )}

          {remoteError?.kind === 'github' && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-900 text-sm">
              <AlertCircle size={18} className="shrink-0 mt-0.5 text-red-600" />
              <div className="space-y-2 min-w-0 w-full">
                <p className="font-medium">
                  {remoteError.title}
                  {remoteError.githubStatus != null && (
                    <span className="font-normal text-red-700"> (HTTP {remoteError.githubStatus})</span>
                  )}
                </p>
                {remoteError.request && (
                  <div className="text-xs bg-white/60 border border-red-100 rounded-md p-2 font-mono text-red-950/90 break-all space-y-1">
                    <p>
                      <span className="text-red-700/80">Path in env (GITHUB_DB_FILE_PATH):</span>{' '}
                      {remoteError.request.path}
                    </p>
                    <p>
                      <span className="text-red-700/80">Encoded segments:</span> {remoteError.request.pathEncoded}
                    </p>
                    <p>
                      <span className="text-red-700/80">GitHub API URL:</span> {remoteError.request.contentsApiUrl}
                    </p>
                  </div>
                )}
                {remoteError.detail && (
                  <details className="text-xs">
                    <summary className="cursor-pointer text-red-700 font-medium">GitHub response (truncated)</summary>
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
              <p className="text-sm font-medium text-slate-700">SQLite databases</p>
              <p className="text-xs text-slate-400">
                All user tables are opened as separate tabs (up to 50k rows per table).
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
