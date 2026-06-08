import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { LibSQLVector } from "@mastra/libsql";
import { MDocument } from "@mastra/rag";
import { embedMany } from "ai";
import {
  BOOKS_DIR,
  CHUNKING_CONFIG,
  embedder,
  INDEX_NAME,
  vectorStore,
} from "./lib";

type ChunkRecord = {
  id: string;
  text: string;
  metadata: {
    citation: string;
    bookId: string;
    bookTitle: string;
    chunkIndex: number;
    text: string;
  };
};

const EMBED_BATCH_SIZE = 96;

async function chunkBook(file: string): Promise<ChunkRecord[]> {
  const bookId = file.replace(/\.md$/, "");
  const raw = await readFile(join(BOOKS_DIR, file), "utf-8");

  const firstLine = raw.split("\n", 1)[0] ?? "";
  const bookTitle = firstLine.startsWith("# ")
    ? firstLine.slice(2).trim()
    : bookId;

  const document = MDocument.fromMarkdown(raw);
  const slices = await document.chunk(CHUNKING_CONFIG);

  const records: ChunkRecord[] = [];
  let kept = 0;
  for (const slice of slices) {
    const text = slice.text.replaceAll(/\s+/g, " ").trim();
    if (text.length < 200) continue;

    kept += 1;
    records.push({
      id: `${bookId}-chunk-${kept}`,
      text,
      metadata: {
        citation: `[${bookId}#${kept}]`,
        bookId,
        bookTitle,
        chunkIndex: kept,
        text,
      },
    });
  }

  return records;
}

async function embedChunks(chunks: ChunkRecord[]): Promise<number[][]> {
  const embeddings: number[][] = [];
  for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
    const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
    const result = await embedMany({
      model: embedder,
      values: batch.map((c) => c.text),
    });
    embeddings.push(...result.embeddings);
  }
  return embeddings;
}

// Pipeline COMPLETO por livro: chunk -> embed -> upsert.
// Pensado para rodar em Promise.all() — o índice já tem que existir.
async function processBook(file: string): Promise<number> {
  const bookId = file.replace(/\.md$/, "");
  console.log(`[${bookId}] start`);

  const chunks = await chunkBook(file);
  if (chunks.length === 0) {
    console.warn(`[${bookId}] sem chunks aproveitáveis`);
    return 0;
  }
  console.log(`[${bookId}] ${chunks.length} chunks -> embedding...`);

  const embeddings = await embedChunks(chunks);

  await vectorStore.upsert({
    indexName: INDEX_NAME,
    ids: chunks.map((c) => c.id),
    vectors: embeddings,
    metadata: chunks.map((c) => c.metadata),
  });

  console.log(`[${bookId}] done (${chunks.length} embeddings persistidos)`);
  return chunks.length;
}

async function ingest() {
  const entries = await readdir(BOOKS_DIR);
  const files = entries.filter((file) => file.endsWith(".md")).sort();
  if (files.length === 0) throw new Error("Nenhum .md encontrado em BOOKS_DIR");

  // 1) Descobrir a dimensão do embedding com uma sonda mínima.
  //    Precisamos disso ANTES do paralelo para criar o índice uma vez só.
  const probe = await embedMany({
    model: embedder,
    values: ["dimension probe"],
  });
  const dimension = probe.embeddings[0]?.length ?? 0;
  if (!dimension)
    throw new Error("Não consegui medir a dimensão do embedding.");

  // 2) (Re)criar o índice UMA vez, fora do paralelo.
  const existing = await vectorStore.listIndexes();
  if (existing.includes(INDEX_NAME)) {
    await vectorStore.deleteIndex({ indexName: INDEX_NAME });
  }
  await vectorStore.createIndex({ indexName: INDEX_NAME, dimension });

  // 3) PROCESSO DE LIVRO INTEIRO em paralelo: chunk + embed + upsert.
  const counts = await Promise.all(files.map((file) => processBook(file)));
  const total = counts.reduce((a, b) => a + b, 0);

  console.log(`✓ ingest concluído: ${total} embeddings em "${INDEX_NAME}"`);
}

// 4) NÃO engolir erros — falhas precisam ser visíveis.
ingest().catch((err) => {
  console.error("Ingest falhou:", err);
  process.exit(1);
});
