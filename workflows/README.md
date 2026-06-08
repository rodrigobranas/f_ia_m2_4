# Aula 04 — RAG com Mastra Workspace (Livros de Programação)

Exemplo mínimo de **RAG (Retrieval-Augmented Generation)** com Mastra Workspace.

O agente responde perguntas sobre livros de programação (eXtreme Programming, Refactoring) buscando trechos relevantes indexados automaticamente a partir de `books/*.md`. A estrutura é mínima:

```
src/
├── lib.ts                 # config compartilhada (paths, modelos)
└── mastra/index.ts        # workspace + agente + Mastra (Studio entrypoint)
scripts/scrape-books.ts    # PDFs → markdown (one-shot, opcional)
books/                     # markdown dos livros (fonte do workspace)
```

## Pré-requisitos

- [Bun](https://bun.sh)
- Chave da **OpenAI** (chat + embeddings) → `OPENAI_API_KEY`

## Setup

```bash
bun install
cp .env.example .env   # edite .env e preencha OPENAI_API_KEY
```

## Como rodar

```bash
# 1. (opcional) cria os .md a partir dos PDFs em books_pdf/
bun run scrape

# 2. abre o Mastra Studio em http://localhost:4111
#    Na subida, o workspace indexa automaticamente books/*.md
bun run dev
```

No Studio → aba **Agents** → `programming-books-agent`. Tente perguntas como:

- _"O que é pair programming?"_
- _"Quando aplicar Extract Method?"_
- _"Quais são as práticas do XP?"_

O agente chama a tool `mastra_workspace_search`, recupera os trechos mais relevantes e responde **citando** cada parágrafo com ids como `extreme-programming-....md#chunk-3`.

## Fluxo do RAG

1. **Scrape** (opcional): cada PDF vira `books/<id>.md`.
2. **Workspace init**: lê `books/**/*.md`, faz chunking (~4000 chars), gera embeddings e grava em `.data/books.db`.
3. **Retrieval** (agente): a tool `mastra_workspace_search` faz busca híbrida (BM25 + vetorial).
4. **Generation** (agente): o LLM responde fundamentando cada parágrafo nos trechos recuperados.

## Scripts

| Script              | O que faz                                                      |
| ------------------- | -------------------------------------------------------------- |
| `bun run scrape`    | Converte `books_pdf/*.pdf` → `books/*.md` com `pdftotext`      |
| `bun run dev`       | Indexa livros e abre o Mastra Studio em `http://localhost:4111` |
| `bun run build`     | `mastra build`                                                 |
| `bun run typecheck` | Verifica tipos                                                 |

## Problemas comuns

- **Studio não acha o agente** — confira se o `src/mastra/index.ts` exporta `mastra`.
- **Resposta "não encontrei nos livros indexados"** — aguarde a indexação terminar na subida do `dev` (pode levar alguns minutos na primeira vez).
- **`pdftotext: command not found`** — instale com `brew install poppler`.
- **`Missing OPENAI_API_KEY`** — preencha o `.env`.
