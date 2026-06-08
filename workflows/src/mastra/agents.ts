import { ModelRouterEmbeddingModel } from "@mastra/core/llm";
import { BOOKS_DIR, CHAT_MODEL, DATA_DIR, SEARCH_INDEX_NAME } from "../lib";
import { LocalFilesystem, Workspace } from "@mastra/core/workspace";
import { LibSQLVector } from "@mastra/libsql";
import { join } from "node:path";
import { embedMany } from "ai";
import { Agent } from "@mastra/core/agent";

const embeddingModel = new ModelRouterEmbeddingModel(
  "openai/text-embedding-3-small",
);

export const booksWorkspace = new Workspace({
  id: "programming-books",
  name: "Livros de Programação",
  bm25: true,
  filesystem: new LocalFilesystem({
    basePath: BOOKS_DIR,
  }),
  vectorStore: new LibSQLVector({
    id: "programming-books-vector",
    url: `file:${join(DATA_DIR, "books.db")}`,
  }),
  embedder: Object.assign(
    async (texts: string[]) => {
      const { embeddings } = await embedMany({
        model: embeddingModel,
        values: texts,
      });
      return embeddings;
    },
    { batch: true as const, maxBatchSize: 500 },
  ),
  autoIndexPaths: ["**/*.md"],
  searchIndexName: SEARCH_INDEX_NAME,
});

await booksWorkspace.init();

export const programmingBooksAgent = new Agent({
  id: "programming-books-agent",
  name: "Agente de Livros de Programação",
  description:
    "Responde perguntas sobre livros de programação usando RAG local.",
  instructions: `
  Você é um especialista em desenvolvimento de software e responde em português.
  Seu conhecimento vem dos livros indexados no workspace, incluindo eXtreme Programming
  e Refactoring (Martin Fowler).
  
  Sempre use a ferramenta mastra_workspace_search antes de responder.
  Baseie-se SOMENTE nos trechos retornados pela tool — não invente nada.
  Cite cada parágrafo factual com o id exato retornado pela tool, ex.:
    extreme-programming-praticas-para-o-dia-a-dia-no-desenvolvimento-agil-de-software.md#chunk-3
  Se a tool incluir intervalo de linhas, inclua também (ex.: :120-145).
  Se os trechos não forem suficientes, diga: "Não encontrei essa informação nos livros indexados."
  `,
  model: CHAT_MODEL,
  workspace: booksWorkspace,
});
