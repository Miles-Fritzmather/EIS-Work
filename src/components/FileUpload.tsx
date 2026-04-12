import { useCallback, useState } from 'react';
import { Upload, Database, AlertCircle, CloudDownload } from 'lucide-react';
import { DataSource } from '../types';
import { parseSQLite } from '../utils/sqlParser';

const REMOTE_DB_API = '/api/remote-db';

interface FileUploadProps {
  onDataLoaded: (sources: DataSource[]) => void;
}

export default function FileUpload({ onDataLoaded }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remoteAccessKey, setRemoteAccessKey] = useState('');

  const processFiles = useCallback(async (files: FileList | File[]) => {
    setError(null);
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
    setIsLoading(true);
    try {
      const headers: HeadersInit = {};
      if (remoteAccessKey.trim()) {
        headers.Authorization = `Bearer ${remoteAccessKey.trim()}`;
      }
      const res = await fetch(REMOTE_DB_API, { headers });
      if (res.status === 503) {
        throw new Error(
          'Remote database is not configured. Set GitHub env vars on Vercel (see env.example).',
        );
      }
      if (res.status === 401) {
        throw new Error('Access key was rejected or is required. Check REMOTE_DB_FETCH_SECRET on Vercel.');
      }
      if (!res.ok) {
        let msg = `Remote load failed (${res.status})`;
        try {
          const j = (await res.json()) as { error?: string; detail?: string };
          if (j.error) msg = j.error;
          if (j.detail) msg = `${msg}: ${j.detail}`;
        } catch {
          /* keep msg */
        }
        throw new Error(msg);
      }
      const blob = await res.blob();
      const dispo = res.headers.get('Content-Disposition');
      const match = dispo?.match(/filename="([^"]+)"/);
      const name = match?.[1] ?? 'remote.sqlite';
      const file = new File([blob], name, { type: 'application/octet-stream' });
      const sources = await parseSQLite(file);
      if (sources.length === 0) {
        throw new Error('No tables found in the remote database.');
      }
      onDataLoaded(sources);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load remote database.');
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
