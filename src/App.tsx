import { useCallback, useRef, useState } from 'react';
import type { VisibilityState, Updater } from '@tanstack/react-table';
import { DataSource, PageView } from './types';
import { parseSQLite } from './utils/sqlParser';
import FileUpload from './components/FileUpload';
import TabBar from './components/TabBar';
import DataTable from './components/DataTable';
import Analytics from './components/Analytics';
import { AlertCircle, X } from 'lucide-react';
import { signOutAndReload } from './utils/signOut';

export default function App() {
  const [sources, setSources] = useState<DataSource[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [view, setView] = useState<PageView>('table');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [addFileError, setAddFileError] = useState<string | null>(null);

  // Per-source column visibility and scroll mode, survive tab switches
  const [columnVisibility, setColumnVisibility] = useState<Record<string, VisibilityState>>({});
  const [sourceVirtualScroll, setSourceVirtualScroll] = useState<Record<string, boolean>>({});

  const getActiveVisibility = (id: string): VisibilityState =>
    columnVisibility[id] ?? {};

  const makeVisibilityUpdater = useCallback(
    (id: string) => (updater: Updater<VisibilityState>) => {
      setColumnVisibility((prev) => {
        const current = prev[id] ?? {};
        const next =
          typeof updater === 'function'
            ? (updater as (old: VisibilityState) => VisibilityState)(current)
            : updater;
        return { ...prev, [id]: next };
      });
    },
    []
  );

  const handleDataLoaded = useCallback((newSources: DataSource[]) => {
    setSources((prev) => {
      const existingNames = new Set(prev.map((s) => s.name));
      const deduped = newSources.map((s) => {
        let name = s.name;
        let i = 2;
        while (existingNames.has(name)) { name = `${s.name} (${i++})`; }
        existingNames.add(name);
        return { ...s, name };
      });
      if (deduped.length > 0) setActiveId(deduped[0].id);
      return [...prev, ...deduped];
    });
  }, []);

  const handleClose = useCallback((id: string) => {
    setSources((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      const next = prev.filter((s) => s.id !== id);
      setActiveId(next.length > 0 ? next[Math.min(idx, next.length - 1)].id : null);
      return next;
    });
    setColumnVisibility((prev) => { const c = { ...prev }; delete c[id]; return c; });
    setSourceVirtualScroll((prev) => { const c = { ...prev }; delete c[id]; return c; });
  }, []);

  const handleAddFile = useCallback(async (files: FileList) => {
    setAddFileError(null);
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
        handleDataLoaded(allSources);
      } else {
        setAddFileError('No data tables found in the uploaded file(s).');
      }
    } catch (e) {
      setAddFileError(e instanceof Error ? e.message : 'Failed to parse file.');
    }
  }, [handleDataLoaded]);

  if (sources.length === 0 || activeId === null) {
    return <FileUpload onDataLoaded={handleDataLoaded} />;
  }

  const activeSource = sources.find((s) => s.id === activeId)!;
  const analyticsSiblings =
    activeSource.sqlMeta != null
      ? sources.filter(
          (s) => s.sqlMeta?.groupId === activeSource.sqlMeta!.groupId && s.id !== activeSource.id,
        )
      : [];

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-slate-100">
      <TabBar
        sources={sources}
        activeId={activeId}
        view={view}
        onSelect={setActiveId}
        onClose={handleClose}
        onViewChange={setView}
        onAddFile={() => fileInputRef.current?.click()}
        activeColumns={activeSource.columns}
        columnVisibility={getActiveVisibility(activeId)}
        onColumnVisibilityChange={makeVisibilityUpdater(activeId)}
        virtualScroll={sourceVirtualScroll[activeId] ?? false}
        onVirtualScrollChange={(v) => setSourceVirtualScroll((p) => ({ ...p, [activeId]: v }))}
        onSignOut={() => void signOutAndReload()}
      />

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".db,.sqlite,.sqlite3"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) handleAddFile(e.target.files);
          e.target.value = '';
        }}
      />

      {addFileError && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-red-50 border-b border-red-200 text-red-700 text-sm">
          <AlertCircle size={14} className="shrink-0" />
          <span className="flex-1">{addFileError}</span>
          <button onClick={() => setAddFileError(null)} className="text-red-400 hover:text-red-600">
            <X size={14} />
          </button>
        </div>
      )}

      <main className="flex-1 overflow-hidden bg-white">
        {view === 'table' ? (
          <DataTable
            key={activeId}
            source={activeSource}
            columnVisibility={getActiveVisibility(activeId)}
            onColumnVisibilityChange={makeVisibilityUpdater(activeId)}
            virtualScroll={sourceVirtualScroll[activeId] ?? false}
          />
        ) : (
          <Analytics
            key={activeId}
            source={activeSource}
            siblingSources={analyticsSiblings}
            onOpenSource={setActiveId}
          />
        )}
      </main>
    </div>
  );
}
