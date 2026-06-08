import { Mastra } from "@mastra/core";
import { Agent } from "@mastra/core/agent";
import { LIBSQL_PROMPT } from "@mastra/libsql";
import { createVectorQueryTool } from "@mastra/rag";
import { INDEX_NAME, CHAT_MODEL, embedder, vectorStore } from "../lib";

const searchBookTool = createVectorQueryTool({
  id: "procura-books",
  description:
    "Busca trechos relevantes  nos do Harry Potter e retorna o texto com a citação",
  vectorStoreName: "books",
  indexName: INDEX_NAME,
  model: embedder,
  includeSources: true,
});

export const sortingHatAgent = new Agent({
  id: "sorting-hat",
  name: "Sorting Hat",
  description:
    "Response perguntas sobre os livros do Harry Potter usando RAG local",
  instructions: `
    Você é um especialista nos livros do Harry Potter e responde em português.
    
    Sempre use a ferramenta search-books antes de responder.
    Baseie-se SOMENTE nos trechos retornados pela tool — não invente nada.
    Cite cada parágrafo factual com o token exato de citação, ex.: [1-pedra-filosofal#3].
    Se os trechos não forem suficientes, diga: "Não encontrei essa informação nos livros indexados."
    
    A tool retorna metadados com:
    - text         (trecho do livro)
    - citation     (ex.: [3-prisioneiro-de-azkaban#42])
    - bookId       (ex.: 3-prisioneiro-de-azkaban)
    - bookTitle    (ex.: Harry Potter e o Prisioneiro de Azkaban)
    - chunkIndex   (posição do trecho dentro do livro)

    <critical>retorno um resultado completo, se preciso, busque multiplas vezes</critical>
    
    ${LIBSQL_PROMPT}`,
  model: CHAT_MODEL,
  tools: {
    searchBooks: searchBookTool,
  },
});

export const mastra = new Mastra({
  agents: { sortingHat: sortingHatAgent },
  vectors: { books: vectorStore },
});
