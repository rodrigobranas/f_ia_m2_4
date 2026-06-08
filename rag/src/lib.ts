import { ModelRouterEmbeddingModel } from "@mastra/core/llm";
import { LibSQLVector } from "@mastra/libsql";
import { existsSync, mkdirSync } from "fs";
import { join, dirname } from "path";

// (cwd já é a raiz) quanto no Mastra Studio (cwd é `src/mastra/public`).
function findProjectRoot(): string {
  let dir = process.cwd();
  for (let i = 0; i < 10; i++) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

export const PROJECT_ROOT = findProjectRoot();

export const CHAT_MODEL = "openai/gpt-5.4-nano";
export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const INDEX_NAME = "harry_potter_books";

// Como cortamos o Markdown em pedaços menores antes de virar vetor.
// `recursive` quebra por parágrafo → sentença → palavra.
// `maxSize`: tamanho máximo (em caracteres) de cada chunk.
// `overlap`: sobreposição entre chunks consecutivos (preserva contexto nas bordas).
export const CHUNKING_CONFIG = {
  strategy: "recursive" as const,
  maxSize: 2000,
  overlap: 200,
};

export const DATA_DIR = join(PROJECT_ROOT, ".data");
export const BOOKS_DIR = join(PROJECT_ROOT, "books");

mkdirSync(DATA_DIR, { recursive: true });

export const embedder = new ModelRouterEmbeddingModel(EMBEDDING_MODEL);

export const vectorStore = new LibSQLVector({
  id: "harry-potter-vector",
  url: `file:${join(DATA_DIR, "books.db")}`,
});
