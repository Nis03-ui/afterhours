import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma.js";
import { evaluationStorage } from "../lib/evaluation-storage.js";
import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";

export const EVALUATION_SOURCE_MAX_BYTES = 20 * 1024 * 1024;

export class EvaluationSourceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const notFound = () =>
  new EvaluationSourceError(404, "EVALUATION_SOURCE_NOT_FOUND", "Evaluation source not found.");
const invalidUpload = (message: string) =>
  new EvaluationSourceError(400, "INVALID_SOURCE_UPLOAD", message);

export type SourceKind = "PDF" | "DOCX" | "TXT";

export function detectSourceKind(originalName: string, buffer: Buffer): SourceKind | null {
  const extension = originalName.toLowerCase().split(".").pop();
  if (extension === "pdf" && buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
    return "PDF";
  }
  if (extension === "docx" && buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05) && (buffer[3] === 0x04 || buffer[3] === 0x06)) {
    return "DOCX";
  }
  if (extension === "txt") {
    if (buffer.length === 0) return null;
    if (buffer.includes(0)) return null;
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      return "TXT";
    } catch {
      return null;
    }
  }
  return null;
}

export function mimeForKind(kind: SourceKind): string {
  if (kind === "PDF") return "application/pdf";
  if (kind === "DOCX") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "text/plain";
}

export async function extractSourceText(kind: SourceKind, buffer: Buffer): Promise<string> {
  if (kind === "TXT") {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).trim();
  }
  if (kind === "DOCX") {
    const result = await mammoth.extractRawText({ buffer });
    return result.value.trim();
  }
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.text.trim();
  } finally {
    await parser.destroy();
  }
}

function presentSource(source: {
  id: string;
  userId: string;
  originalName: string;
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
  extractionStatus: string;
  extractionError: string | null;
  extractionUpdatedAt: Date | null;
  uploadedAt: Date;
  updatedAt: Date;
  archivedAt: Date | null;
  deletedAt: Date | null;
}) {
  return {
    id: source.id,
    originalName: source.originalName,
    displayName: source.displayName,
    mimeType: source.mimeType,
    sizeBytes: source.sizeBytes,
    checksum: source.checksum,
    extractionStatus: source.extractionStatus,
    extractionError: source.extractionError,
    extractionUpdatedAt: source.extractionUpdatedAt,
    uploadedAt: source.uploadedAt,
    updatedAt: source.updatedAt,
    archivedAt: source.archivedAt,
    deletedAt: source.deletedAt,
  };
}

export async function uploadEvaluationSource(
  userId: string,
  originalName: string,
  buffer: Buffer,
) {
  if (!originalName || originalName.length > 255) {
    throw invalidUpload("The original filename is invalid.");
  }
  if (buffer.length === 0) throw invalidUpload("The uploaded file is empty.");
  if (buffer.length > EVALUATION_SOURCE_MAX_BYTES) {
    throw invalidUpload("The uploaded file exceeds the 20 MB size limit.");
  }
  const kind = detectSourceKind(originalName, buffer);
  if (!kind) {
    throw invalidUpload("The file type or content is unsupported or malformed.");
  }

  const checksum = createHash("sha256").update(buffer).digest("hex");
  let storageKey: string | null = null;
  try {
    storageKey = await evaluationStorage.save(buffer, mimeForKind(kind));
    const displayName = originalName.replace(/\.[^.]+$/, "").trim().slice(0, 200) || "Untitled source";
    const source = await prisma.evaluationSource.create({
      data: {
        userId,
        originalName,
        displayName,
        mimeType: mimeForKind(kind),
        sizeBytes: buffer.length,
        storageKey,
        checksum,
        extractionStatus: "PROCESSING",
      },
    });

    try {
      const text = await extractSourceText(kind, buffer);
      if (!text) {
        const updated = await prisma.evaluationSource.update({
          where: { userId_id: { userId, id: source.id } },
          data: {
            extractionStatus: "FAILED",
            extractionError: "No extractable text was found. Scanned PDFs may require OCR.",
            extractedText: null,
            extractionUpdatedAt: new Date(),
          },
        });
        return presentSource(updated);
      }
      const updated = await prisma.evaluationSource.update({
        where: { userId_id: { userId, id: source.id } },
        data: {
          extractionStatus: "COMPLETED",
          extractionError: null,
          extractedText: text.slice(0, 2_000_000),
          extractionUpdatedAt: new Date(),
        },
      });
      return presentSource(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Text extraction failed.";
      const safeMessage = message.slice(0, 2000);
      const updated = await prisma.evaluationSource.update({
        where: { userId_id: { userId, id: source.id } },
        data: {
          extractionStatus: "FAILED",
          extractionError: safeMessage,
          extractionUpdatedAt: new Date(),
        },
      });
      return presentSource(updated);
    }
  } catch (error) {
    if (storageKey) {
      try {
        await evaluationStorage.remove(storageKey);
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          "Evaluation source upload failed and its stored file cleanup failed.",
        );
      }
    }
    throw error;
  }
}

export async function listEvaluationSources(
  userId: string,
  query: { page: number; limit: number; q?: string; archived: boolean; extractionStatus?: string },
) {
  const where: import("../generated/prisma/client.js").Prisma.EvaluationSourceWhereInput = {
    userId,
    deletedAt: null,
    archivedAt: query.archived ? { not: null } : null,
    ...(query.extractionStatus
      ? { extractionStatus: query.extractionStatus as "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" }
      : {}),
    ...(query.q
      ? {
          OR: [
            { displayName: { contains: query.q, mode: "insensitive" } },
            { originalName: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [sources, total] = await Promise.all([
    prisma.evaluationSource.findMany({
      where,
      orderBy: [{ uploadedAt: "desc" }, { id: "desc" }],
      skip,
      take: query.limit,
    }),
    prisma.evaluationSource.count({ where }),
  ]);
  return {
    sources: sources.map(presentSource),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function getEvaluationSource(userId: string, sourceId: string) {
  const source = await prisma.evaluationSource.findFirst({
    where: { userId, id: sourceId, deletedAt: null },
  });
  if (!source) throw notFound();
  return presentSource(source);
}

export async function updateEvaluationSource(
  userId: string,
  sourceId: string,
  input: { displayName: string },
) {
  const updated = await prisma.evaluationSource.updateMany({
    where: { userId, id: sourceId, deletedAt: null },
    data: { displayName: input.displayName },
  });
  if (updated.count !== 1) throw notFound();
  return getEvaluationSource(userId, sourceId);
}

export async function setEvaluationSourceArchived(
  userId: string,
  sourceId: string,
  archived: boolean,
) {
  const updated = await prisma.evaluationSource.updateMany({
    where: { userId, id: sourceId, deletedAt: null },
    data: { archivedAt: archived ? new Date() : null },
  });
  if (updated.count !== 1) throw notFound();
  return getEvaluationSource(userId, sourceId);
}

export async function deleteEvaluationSource(userId: string, sourceId: string) {
  const source = await prisma.evaluationSource.findFirst({
    where: { userId, id: sourceId, deletedAt: null },
  });
  if (!source) throw notFound();
  const references = await prisma.assessmentReference.count({
    where: { userId, sourceId },
  });
  if (references > 0) {
    throw new EvaluationSourceError(
      409,
      "EVALUATION_SOURCE_IN_USE",
      "Detach this source from assessments before deleting it.",
    );
  }
  await prisma.evaluationSource.updateMany({
    where: { userId, id: sourceId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  await evaluationStorage.remove(source.storageKey);
}

export async function getEvaluationSourceFile(userId: string, sourceId: string) {
  const source = await prisma.evaluationSource.findFirst({
    where: { userId, id: sourceId, deletedAt: null },
  });
  if (!source) throw notFound();
  return {
    source,
    buffer: await evaluationStorage.read(source.storageKey),
  };
}

export async function getEvaluationSourceText(userId: string, sourceId: string) {
  const source = await prisma.evaluationSource.findFirst({
    where: { userId, id: sourceId, deletedAt: null },
  });
  if (!source) throw notFound();
  const text = source.extractedText?.slice(0, 100_000) ?? "";
  return {
    text,
    truncated: (source.extractedText?.length ?? 0) > text.length,
    extractionStatus: source.extractionStatus,
    extractionError: source.extractionError,
  };
}
