import Papa from 'papaparse';
import { DataSource } from '../types';

export function parseCSV(file: File): Promise<DataSource> {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
      complete: (results) => {
        const columns = results.meta.fields ?? [];
        resolve({
          id: crypto.randomUUID(),
          name: file.name.replace(/\.[^/.]+$/, ''),
          columns,
          rows: results.data as Record<string, unknown>[],
        });
      },
      error: (err) => reject(new Error(err.message)),
    });
  });
}
