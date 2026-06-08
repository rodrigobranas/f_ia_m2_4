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

export const CHAT_MODEL = "openai/gpt-5.4-mini";
export const SEARCH_INDEX_NAME = "programming_books";

export const DATA_DIR = join(PROJECT_ROOT, ".data");
export const BOOKS_DIR = join(PROJECT_ROOT, "books");

mkdirSync(DATA_DIR, { recursive: true });

export const BOOKS = {
  "extreme-programming": {
    label: "eXtreme Programming",
    filename:
      "extreme-programming-praticas-para-o-dia-a-dia-no-desenvolvimento-agil-de-software.md",
  },
  refactoring: {
    label: "Refactoring (Martin Fowler)",
    filename:
      "refatora-o-aperfei-oando-o-design-de-c-digos-existentes-autor-martin-fowler.md",
  },
} as const;

export type BookSlug = keyof typeof BOOKS;
export const VALID_BOOK_SLUGS = Object.keys(BOOKS) as BookSlug[];

export function isValidBookSlug(value: string): value is BookSlug {
  return VALID_BOOK_SLUGS.includes(value as BookSlug);
}
