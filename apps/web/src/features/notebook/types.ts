export interface NotebookFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotebookNoteSummary {
  id: string;
  folderId: string | null;
  title: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string | null;
}

export interface NotebookNote extends NotebookNoteSummary {
  content: string;
  archivedAt: string | null;
}

export interface NotebookPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface NotebookNotePage {
  notes: NotebookNoteSummary[];
  pagination: NotebookPagination;
}

export interface NotebookNotesQuery {
  page: number;
  limit: number;
  folderId?: string;
  archived?: boolean;
}

export interface NotebookSearchQuery {
  q: string;
  page: number;
  limit: number;
}
