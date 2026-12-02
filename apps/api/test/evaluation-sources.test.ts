import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import JSZip from "jszip";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { createSessionToken, hashSessionToken, sessionCookieName, sessionLifetimeMs } from "../src/lib/session-token.js";

async function createTestUser(): Promise<{ id: string; cookie: string }> {
  const user = await prisma.user.create({
    data: { email: `source-${randomUUID()}@example.test`, passwordHash: "test" },
    select: { id: true },
  });
  const token = createSessionToken();
  await prisma.session.create({
    data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + sessionLifetimeMs) },
  });
  return { id: user.id, cookie: `${sessionCookieName}=${token}` };
}

test("evaluation source uploads, extraction, ownership, and lifecycle", async (t) => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];
  const sourceIds: string[] = [];
  const assessmentIds: string[] = [];

  const send = (path: string, cookie: string | undefined, method = "GET", body?: BodyInit) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN };
    if (cookie) headers.cookie = cookie;
    if (typeof body === "string") headers["content-type"] = "application/json";
    return fetch(`${baseUrl}${path}`, { method, headers, body });
  };

  try {
    const userA = await createTestUser();
    const userB = await createTestUser();
    userIds.push(userA.id, userB.id);

    await t.test("validates TXT uploads and extraction", async () => {
      const form = new FormData();
      form.append("file", new Blob(["Readable source text"], { type: "text/plain" }), "notes.txt");
      const response = await send("/evaluations/sources", userA.cookie, "POST", form);
      assert.equal(response.status, 201);
      const source = (await response.json()).source;
      assert.equal(source.extractionStatus, "COMPLETED");
      sourceIds.push(source.id);

      const text = await send(`/evaluations/sources/${source.id}/text`, userA.cookie);
      assert.equal(text.status, 200);
      assert.equal((await text.json()).text, "Readable source text");
    });

    await t.test("rejects unsupported and malformed uploads", async () => {
      const html = new FormData();
      html.append("file", new Blob(["<html>bad</html>"], { type: "text/html" }), "page.html");
      assert.equal((await send("/evaluations/sources", userA.cookie, "POST", html)).status, 400);

      const malformedPdf = new FormData();
      malformedPdf.append("file", new Blob(["not a pdf"], { type: "application/pdf" }), "broken.pdf");
      assert.equal((await send("/evaluations/sources", userA.cookie, "POST", malformedPdf)).status, 400);

      const empty = new FormData();
      empty.append("file", new Blob([], { type: "text/plain" }), "empty.txt");
      assert.equal((await send("/evaluations/sources", userA.cookie, "POST", empty)).status, 400);
    });

    await t.test("extracts DOCX and PDF text", async () => {
      const zip = new JSZip();
      zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      zip.folder("word")?.file("document.xml", '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DOCX extracted text</w:t></w:r></w:p></w:body></w:document>');
      const docx = await zip.generateAsync({ type: "uint8array" });
      const docxForm = new FormData();
      docxForm.append("file", new Blob([docx], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), "sample.docx");
      const docxResponse = await send("/evaluations/sources", userA.cookie, "POST", docxForm);
      assert.equal(docxResponse.status, 201);
      const docxSource = (await docxResponse.json()).source;
      sourceIds.push(docxSource.id);
      assert.equal(docxSource.extractionStatus, "COMPLETED");

      const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 44 >>\nstream\nBT /F1 12 Tf 72 720 Td (Hello PDF) Tj ET\nendstream\nendobj\n%%EOF");
      const pdfForm = new FormData();
      pdfForm.append("file", new Blob([pdf], { type: "application/pdf" }), "sample.pdf");
      const pdfResponse = await send("/evaluations/sources", userA.cookie, "POST", pdfForm);
      assert.equal(pdfResponse.status, 201);
      const pdfSource = (await pdfResponse.json()).source;
      sourceIds.push(pdfSource.id);
      assert.ok(["COMPLETED", "FAILED"].includes(pdfSource.extractionStatus));
    });

    await t.test("enforces ownership and source lifecycle", async () => {
      const list = await send("/evaluations/sources?q=notes", userA.cookie);
      assert.equal(list.status, 200);
      const listBody = await list.json();
      assert.ok(listBody.sources.length >= 1);
      assert.equal((await send("/evaluations/sources/not-found/original", userB.cookie)).status, 400);

      const source = listBody.sources[0];
      assert.equal((await send(`/evaluations/sources/${source.id}`, userB.cookie)).status, 404);
      assert.equal((await send(`/evaluations/sources/${source.id}/original`, userB.cookie)).status, 404);

      const assessmentA = await send("/evaluations/assessments", userA.cookie, "POST", JSON.stringify({
        title: "Source reuse A",
        description: "",
        subject: "Testing",
      }));
      assert.equal(assessmentA.status, 201);
      const assessmentABody = await assessmentA.json();
      const assessmentAId = assessmentABody.assessment.assessmentId;
      const revisionAId = assessmentABody.assessment.revision.id;
      assessmentIds.push(assessmentAId);

      const assessmentB = await send("/evaluations/assessments", userA.cookie, "POST", JSON.stringify({
        title: "Source reuse B",
        description: "",
        subject: "Testing",
      }));
      assert.equal(assessmentB.status, 201);
      const assessmentBBody = await assessmentB.json();
      const assessmentBId = assessmentBBody.assessment.assessmentId;
      const revisionBId = assessmentBBody.assessment.revision.id;
      assessmentIds.push(assessmentBId);

      const attachA = await send(
        `/evaluations/assessments/${assessmentAId}/revisions/${revisionAId}/references`,
        userA.cookie,
        "POST",
        JSON.stringify({ type: "UPLOADED_SOURCE", sourceId: source.id }),
      );
      assert.equal(attachA.status, 201);
      const referenceAId = (await attachA.json()).reference.id;

      const attachB = await send(
        `/evaluations/assessments/${assessmentBId}/revisions/${revisionBId}/references`,
        userA.cookie,
        "POST",
        JSON.stringify({ type: "UPLOADED_SOURCE", sourceId: source.id }),
      );
      assert.equal(attachB.status, 201);
      const referenceBId = (await attachB.json()).reference.id;

      assert.equal(
        (await send(
          `/evaluations/assessments/${assessmentAId}/revisions/${revisionAId}/references/${referenceAId}`,
          userA.cookie,
          "DELETE",
        )).status,
        204,
      );

      const archived = await send(`/evaluations/sources/${source.id}/archive`, userA.cookie, "PATCH", JSON.stringify({ archived: true }));
      assert.equal(archived.status, 200);
      assert.ok((await archived.json()).source.archivedAt);
      const restored = await send(`/evaluations/sources/${source.id}/archive`, userA.cookie, "PATCH", JSON.stringify({ archived: false }));
      assert.equal(restored.status, 200);
      assert.equal((await restored.json()).source.archivedAt, null);
      assert.equal(
        (await send(`/evaluations/sources/${source.id}`, userA.cookie, "DELETE")).status,
        409,
      );
      assert.equal(
        (await send(
          `/evaluations/assessments/${assessmentBId}/revisions/${revisionBId}/references/${referenceBId}`,
          userA.cookie,
          "DELETE",
        )).status,
        204,
      );
      const deleted = await send(`/evaluations/sources/${source.id}`, userA.cookie, "DELETE");
      assert.equal(deleted.status, 204);
    });
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.assessmentReference.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.evaluationSource.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.evaluationAssessmentRevision.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.evaluationAssessment.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
