# Aula 03 — RAG com Mastra (Harry Potter)

Exemplo mínimo de **RAG (Retrieval-Augmented Generation)** com Mastra.

O agente responde perguntas sobre os livros do Harry Potter buscando antes os trechos relevantes em um banco vetorial local (LibSQL). A estrutura é mínima:

```
src/
├── shared.ts              # config + embedder + vector store (compartilhado)
├── mastra/index.ts        # tool + agente + Mastra (Studio entrypoint)
└── ingest.ts              # markdown → chunks → embeddings → LibSQL (one-shot)
scripts/scrape-books.ts    # PDFs → markdown (one-shot, opcional)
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
# 1. (one-shot) cria os .md a partir dos PDFs em books_pdf/
bun run scrape

# 2. (one-shot) gera embeddings e popula o índice em .data/books.db
bun run ingest

# 3. abre o Mastra Studio em http://localhost:4111
bun run dev
```

No Studio → aba **Agents** → `harry-potter-agent`. Tente perguntas como:

- _"Quem é o padrinho do Harry?"_
- _"O que é um horcrux?"_
- _"Como o Harry sobreviveu ao feitiço da morte quando era bebê?"_

O agente chama a tool `search-books`, recupera os trechos mais próximos da pergunta e responde **citando** cada parágrafo com tokens como `[3-prisioneiro-de-azkaban#42]`.

## Fluxo do RAG

1. **Scrape** (`pdftotext`): cada PDF vira `books/<id>.md`.
2. **Chunking** (`@mastra/rag`): cada `.md` é cortado em pedaços de ~2000 chars com overlap de 200.
3. **Embedding** (OpenAI `text-embedding-3-small`): cada chunk vira um vetor de 1536 dimensões.
4. **Indexação** (LibSQL): vetores + metadados vão para `.data/books.db`.
5. **Retrieval** (agente): a tool `search-books` busca por similaridade os trechos mais próximos da pergunta.
6. **Generation** (agente): o LLM responde fundamentando cada parágrafo nos chunks recuperados.

## Scripts

| Script              | O que faz                                                      |
| ------------------- | -------------------------------------------------------------- |
| `bun run scrape`    | Converte `books_pdf/*.pdf` → `books/*.md` com `pdftotext`      |
| `bun run ingest`    | Constrói o índice vetorial em `.data/books.db`                 |
| `bun run dev`       | Abre o Mastra Studio em `http://localhost:4111`                |
| `bun run build`     | `mastra build`                                                 |
| `bun run typecheck` | Verifica tipos                                                 |

## Problemas comuns

- **Studio não acha o agente** — confira se o `src/mastra/index.ts` exporta `mastra`.
- **Resposta "não encontrei nos livros indexados"** — rode `bun run ingest` (índice vazio).
- **`pdftotext: command not found`** — instale com `brew install poppler`.
- **`Missing OPENAI_API_KEY`** — preencha o `.env`.
