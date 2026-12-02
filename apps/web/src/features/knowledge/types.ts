export interface KnowledgeTopic {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeTag {
  id: string;
  name: string;
}

export interface KnowledgeSource {
  id: string;
  label: string | null;
  url: string;
  createdAt: string;
}

export interface KnowledgeNoteReference {
  noteId: string;
  title: string;
  folderName: string | null;
  updatedAt: string;
  archivedAt: string | null;
  deletedAt: string | null;
}

export interface KnowledgeEntrySummary {
  id: string;
  topicId: string | null;
  topicName: string | null;
  title: string;
  summary: string;
  keyConcepts: string[];
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  tags: KnowledgeTag[];
}

export interface KnowledgeEntry extends Omit<
  KnowledgeEntrySummary,
  "topicName"
> {
  topic: Pick<KnowledgeTopic, "id" | "name"> | null;
  content: string;
  sources: KnowledgeSource[];
  noteReferences: KnowledgeNoteReference[];
}

export interface KnowledgePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface KnowledgeEntryPage {
  entries: KnowledgeEntrySummary[];
  pagination: KnowledgePagination;
}

export interface KnowledgeEntriesQuery {
  page: number;
  limit: number;
  q?: string;
  topicId?: string;
  tag?: string;
  archived: boolean;
}

export interface KnowledgeSourceInput {
  label?: string;
  url: string;
}

export interface CreateKnowledgeEntryInput {
  title: string;
  content: string;
  summary: string;
  keyConcepts: string[];
  topicId: string | null;
  tags: string[];
  sources: KnowledgeSourceInput[];
  referenceNoteIds: string[];
}

export type UpdateKnowledgeEntryInput = Partial<CreateKnowledgeEntryInput> & {
  archived?: boolean;
};

export interface KnowledgeNoteReferenceSearchResult {
  noteId: string;
  title: string;
  folderName: string | null;
  updatedAt: string;
}
