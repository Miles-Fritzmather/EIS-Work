import { useCallback, useState } from 'react';
import { Upload, FileText, Database, Table, AlertCircle } from 'lucide-react';
import { DataSource } from '../types';
import { parseCSV } from '../utils/csvParser';
import { parseSQLite } from '../utils/sqlParser';
import { parseXLSX } from '../utils/xlsxParser';

interface FileUploadProps {
  onDataLoaded: (sources: DataSource[]) => void;
}

export default function FileUpload({ onDataLoaded }: FileUploadProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const processFiles = useCallback(async (files: FileList | File[]) => {
    setError(null);
    setIsLoading(true);
    const fileArray = Array.from(files);
    const allSources: DataSource[] = [];

    try {
      for (const file of fileArray) {
        const ext = file.name.split('.').pop()?.toLowerCase();
        if (ext === 'csv') {
          allSources.push(await parseCSV(file));
        } else if (ext === 'db' || ext === 'sqlite' || ext === 'sqlite3') {
          allSources.push(...(await parseSQLite(file)));
        } else if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
          allSources.push(...(await parseXLSX(file)));
        } else {
          throw new Error(`Unsupported file type: .${ext}. Please use .csv, .xlsx, .db, or .sqlite`);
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
          <p className="text-slate-500">Upload a CSV or SQLite file to get started</p>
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
                <p className="text-xs text-slate-400 mt-1">Supports CSV, XLSX, SQLite (.db, .sqlite)</p>
              </div>
            </div>
          )}
          <input
            type="file"
            className="hidden"
            accept=".csv,.xlsx,.xls,.ods,.db,.sqlite,.sqlite3"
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

        <div className="mt-6 grid grid-cols-3 gap-3">
          <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200">
            <div className="p-2 bg-green-50 rounded-lg">
              <FileText size={18} className="text-green-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-700">CSV Files</p>
              <p className="text-xs text-slate-400">One table per file</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200">
            <div className="p-2 bg-blue-50 rounded-lg">
              <Table size={18} className="text-blue-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-700">Excel / ODS</p>
              <p className="text-xs text-slate-400">One tab per sheet</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-white rounded-xl border border-slate-200">
            <div className="p-2 bg-purple-50 rounded-lg">
              <Database size={18} className="text-purple-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-700">SQLite Files</p>
              <p className="text-xs text-slate-400">All tables imported</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
