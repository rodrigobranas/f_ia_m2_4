import { createStep, createWorkflow } from "@mastra/core/workflows";
import slugify from "slugify";
import { z } from "zod";

import {
  BOOKS,
  type BookSlug,
  isValidBookSlug,
  VALID_BOOK_SLUGS,
} from "../../lib";
import { programmingBooksAgent } from "../agents";

export const stateSchema = z.object({
  name: z.string().optional(),
  book: z.enum(["extreme-programming", "refactoring"]).nullable().default(null),
  bookLabel: z.string().optional(),
  chapters: z
    .array(z.object({ number: z.number(), title: z.string() }))
    .optional(),
  selectedChapters: z.array(z.number()).optional(),
});

const chapterSchema = z.object({
  number: z.number(),
  title: z.string(),
});

const chaptersSchema = z.object({
  chapters: z.array(chapterSchema),
});

const summarySchema = z.object({
  chapterNumber: z.number(),
  chapterTitle: z.string(),
  summary: z.string(),
});

const collectedSchema = z.object({
  name: z.string(),
  book: z.string(),
  bookLabel: z.string(),
  summaries: z.array(summarySchema),
});

const finalResultSchema = collectedSchema.extend({
  files: z.array(z.string()),
});

const userSchema = z.object({ name: z.string().describe("Nome do usuário") });
const bookSchema = z.object({ book: z.string() });

// Step 1: Save user name

const saveUserNameStep = createStep({
  id: "save-user-name",
  description: "Salve o nome do usuário no estado do workflow",
  inputSchema: userSchema,
  outputSchema: userSchema,
  stateSchema: stateSchema,
  execute: async ({ inputData, setState, state }) => {
    await setState({ ...state, name: inputData.name });
    return { name: inputData.name };
  },
});

// Step 2: Human in the loop: perguntar qual o livro

const askBookStep = createStep({
  id: "ask-book",
  description: "Perguntar ao usuário qual livro deseja estudar",
  inputSchema: userSchema,
  outputSchema: bookSchema,
  stateSchema: stateSchema,
  suspendSchema: z.object({
    message: z.string(),
    options: z.array(z.string()),
  }),
  resumeSchema: z.object({
    book: z.string(),
  }),
  execute: async ({ resumeData, suspend, setState, state }) => {
    if (!resumeData) {
      const name = state.name ?? "Unknown";
      return suspend({
        message: `Olá ${name}, qual livro você deseja estudar?`,
        options: [...VALID_BOOK_SLUGS],
      });
    }

    const { book } = resumeData;
    const isValid = isValidBookSlug(book);

    await setState({
      ...state,
      book: isValid ? book : null,
      bookLabel: isValid ? BOOKS[book].label : undefined,
    });

    return { book };
  },
});

// Step 3 - Branch: validação do livro

const validBookStep = createStep({
  id: "valid-book",
  description: "Repassa o slug do livro qunado válido",
  inputSchema: bookSchema,
  outputSchema: bookSchema,
  execute: async ({ inputData }) => inputData,
});

const invalidBookStep = createStep({
  id: "invalid-book",
  description: "Interrompe o workflow quando o livro não é válido",
  inputSchema: bookSchema,
  outputSchema: bookSchema,
  execute: async ({ inputData }) => {
    throw new Error(
      `Livro inválido: ${inputData.book}. Escolha: ${VALID_BOOK_SLUGS.join(" ou ")}`,
    );
  },
});

// Step 4 - Agente vai descobrir qual capitulos o livro escolhido tem

const discoverChaptersStep = createStep({
  id: "discover-chapters",
  description: "Agente descobre quais capitulos o livro escolhido tem",
  stateSchema,
  inputSchema: z.object({
    "valid-book": bookSchema.optional(),
    "invalid-book-error": bookSchema.optional(),
  }),
  outputSchema: chaptersSchema,
  execute: async ({ state, setState }) => {
    const bookSlug = state.book as BookSlug;
    const book = BOOKS[bookSlug];
    const prompt = `Liste TODOS os capítulos do livro "${book.label}" (arquivo: ${book.filename}).
    Use mastra_workspace_search para consultar o sumário do livro.
    Retorne apenas o número e o título de cada capítulo, em ordem.`;

    const { object } = await programmingBooksAgent.generate(prompt, {
      structuredOutput: { schema: chaptersSchema },
    });

    await setState({ ...state, chapters: object.chapters });
    return object;
  },
});

// Step 5 - Perguntar ao usuário quais capitulos ele quer estudar

const askChaptersStep = createStep({
  id: "ask-chapters",
  description: "Pergunta ao usuário quais capitulos deseja estudar",
  stateSchema,
  inputSchema: chaptersSchema,
  outputSchema: z.object({ chapterNumbers: z.array(z.number()) }),
  suspendSchema: z.object({
    message: z.string(),
    chapters: z.array(chapterSchema),
  }),
  resumeSchema: z.object({
    chapterNumbers: z.array(z.number()),
  }),
  execute: async ({ inputData, resumeData, suspend, setState, state }) => {
    if (!resumeData) {
      const name = state.name ?? "Unknown";
      return suspend({
        message: `Olá ${name}, quais capítulos você deseja estudar?`,
        chapters: inputData.chapters,
      });
    }

    await setState({
      ...state,
      selectedChapters: resumeData.chapterNumbers,
    });

    return { chapterNumbers: resumeData.chapterNumbers };
  },
});

// Step 6 - Sobre cada capitulo escolhido, um summary irá ser criado

const summarizeChapterStep = createStep({
  id: "summarize-chapter",
  description: "Agente pega o capitulo e faz um resumo",
  inputSchema: chapterSchema.extend({ bookLabel: z.string() }),
  outputSchema: summarySchema,
  execute: async ({ inputData }) => {
    const { number, title, bookLabel } = inputData;
    const prompt = `Faça um resumo didático em português do capítulo ${number} "${title}" do livro "${bookLabel}".
    Use mastra_workspace_search para buscar o conteúdo do capítulo no workspace.
    O resumo deve ter 10 parágrafos, explicando os conceitos principais de forma clara para um estudante.`;

    const { object } = await programmingBooksAgent.generate(prompt, {
      structuredOutput: { schema: summarySchema },
    });

    return object;
  },
});

// Step 7 - Coleta o resultado da listagem de summary

const collectResultsStep = createStep({
  id: "collect-results",
  description: "Agrega os resumos gerados pelo foreach",
  inputSchema: z.array(summarySchema),
  outputSchema: collectedSchema,
  stateSchema,
  execute: async ({ inputData, state }) => ({
    name: state.name!,
    book: state.book!,
    bookLabel: state.bookLabel ?? BOOKS[state.book as BookSlug].label,
    summaries: inputData,
  }),
});

// Step 8 - Escrever os arquivos de summary localmente

const writeSummariesStep = createStep({
  id: "write-summaries",
  description: "Agente escreve os arquivos de summary",
  inputSchema: collectedSchema,
  outputSchema: finalResultSchema,
  execute: async ({ inputData }) => {
    const { book, bookLabel, summaries } = inputData;

    const paths = summaries.map((s) => {
      const num = String(s.chapterNumber).padStart(2, "0");
      const slug = slugify(s.chapterTitle, { lower: true, strict: true });
      return `summaries/${book}/${num}-${slug}.md`;
    });

    const sections = summaries
      .map(
        (s) =>
          `### Capitulo ${s.chapterNumber} - ${s.chapterTitle}\n\n${s.summary}`,
      )
      .join("\n\n---\n\n");

    const prompt = `Salve os resumos abaixo do livro "${bookLabel}" como arquivos markdown no workspace.

    Crie UM arquivo por capítulo usando a tool mastra_workspace_write_file, exatamente nestes caminhos: ${paths.join(", ")}.
    
    Cada arquivo deve conter:
    - Um título H1 com "Capítulo {número} — {título}"
    - Uma linha com "**Livro:** ${bookLabel}"
    - Uma linha em branco
    - O texto do resumo correspondente, sem alterações
    
    Conteúdo dos resumos:
    
    ${sections}
    
    Após criar todos os arquivos, retorne a lista dos caminhos efetivamente escritos.`;

    const { object } = await programmingBooksAgent.generate(prompt, {
      structuredOutput: { schema: z.object({ files: z.array(z.string()) }) },
    });

    return { ...inputData, files: object.files };
  },
});

// Workflow

export const studyBookWorkflow = createWorkflow({
  id: "study-book",
  inputSchema: userSchema,
  outputSchema: finalResultSchema,
  stateSchema: stateSchema,
})
  .then(saveUserNameStep)
  .then(askBookStep)
  .branch([
    [async ({ inputData }) => isValidBookSlug(inputData.book), validBookStep],
    [
      async ({ inputData }) => !isValidBookSlug(inputData.book),
      invalidBookStep,
    ],
  ])
  .then(discoverChaptersStep)
  .then(askChaptersStep)
  .map(async ({ getStepResult, state }) => {
    const { chapterNumbers } = getStepResult<{ chapterNumbers: number[] }>(
      "ask-chapters",
    );
    const discovered = getStepResult<{
      chapters: Array<{ number: number; title: string }>;
    }>("discover-chapters");
    const chapters = discovered?.chapters ?? state.chapters ?? [];
    const bookLabel = state.bookLabel ?? BOOKS[state.book as BookSlug].label;

    return chapterNumbers
      .map((num) => {
        const target = Number(num);
        const chapter = chapters.find((c) => Number(c.number) === target);
        if (!chapter) return null;
        return { number: chapter.number, title: chapter.title, bookLabel };
      })
      .filter(
        (item): item is { number: number; title: string; bookLabel: string } =>
          item !== null,
      );
  })
  .foreach(summarizeChapterStep, { concurrency: 3 })
  .then(collectResultsStep)
  .then(writeSummariesStep)
  .commit();
