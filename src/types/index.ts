export interface DataSource {
  id: string;
  name: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

export type PageView = 'table' | 'analytics';
