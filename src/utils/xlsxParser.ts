import * as XLSX from 'xlsx';
import { DataSource } from '../types';

export function parseXLSX(file: File): Promise<DataSource[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'array', cellDates: true });

        const sources: DataSource[] = workbook.SheetNames.flatMap((sheetName) => {
          const worksheet = workbook.Sheets[sheetName];
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
            worksheet,
            { defval: null, raw: false }
          );

          // Skip completely empty sheets
          if (rows.length === 0) return [];

          const columns = Object.keys(rows[0]);
          return [{
            id: crypto.randomUUID(),
            name: sheetName,
            columns,
            rows,
          }];
        });

        resolve(sources);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Failed to parse spreadsheet.'));
      }
    };

    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsArrayBuffer(file);
  });
}
