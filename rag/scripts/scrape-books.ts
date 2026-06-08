/**
 * Script ONE-SHOT — converte os PDFs em `books_pdf/` para Markdown em `books/`.
 * Depois disso o exemplo de RAG usa apenas os .md locais — você NÃO precisa
 * rodar isto de novo.
 *
 *   books_pdf/*.pdf   →   pdftotext   →   books/*.md
 *
 * Como rodar:  bun run scrape
 *
 * Pré-requisito: `pdftotext` (Poppler).  No macOS:  brew install poppler
 */

import { spawnSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const PDF_DIR = join(process.cwd(), "books_pdf");
const BOOKS_DIR = join(process.cwd(), "books");

// Mapeia cada PDF para o slug e título usados no índice vetorial.
// A ordem aqui é a CANÔNICA de leitura (1 → 7, + 8 — A Criança Amaldiçoada).
const books = [
  {
    pdf: "04_Livro Harry Potter e a Pedra Filosofal.pdf",
    id: "1-pedra-filosofal",
    title: "Harry Potter e a Pedra Filosofal",
  },
  {
    pdf: "02_Livro Harry Potter e a Câmara Secreta.pdf",
    id: "2-camara-secreta",
    title: "Harry Potter e a Câmara Secreta",
  },
  {
    pdf: "07_Livro Harry Potter e o Prisioneiro de Azkaban.pdf",
    id: "3-prisioneiro-de-azkaban",
    title: "Harry Potter e o Prisioneiro de Azkaban",
  },
  {
    pdf: "06_Livro Harry Potter e o Cálice de Fogo.pdf",
    id: "4-calice-de-fogo",
    title: "Harry Potter e o Cálice de Fogo",
  },
  {
    pdf: "03_Livro Harry Potter e a Ordem da Fênix.pdf",
    id: "5-ordem-da-fenix",
    title: "Harry Potter e a Ordem da Fênix",
  },
  {
    pdf: "08_Livro Harry Potter e o enigma do Príncipe.pdf",
    id: "6-enigma-do-principe",
    title: "Harry Potter e o Enigma do Príncipe",
  },
  {
    pdf: "05_Livro Harry Potter e as Relíquias da Morte.pdf",
    id: "7-reliquias-da-morte",
    title: "Harry Potter e as Relíquias da Morte",
  },
  {
    pdf: "01_Livro Harry Potter e a Criança Amaldiçoada.pdf",
    id: "8-crianca-amaldicoada",
    title: "Harry Potter e a Criança Amaldiçoada",
  },
] as const;

function pdfToText(pdfPath: string): string {
  // `-layout` preserva colunas; `-enc UTF-8` evita acentos quebrados.
  const result = spawnSync(
    "pdftotext",
    ["-layout", "-enc", "UTF-8", pdfPath, "-"],
    { encoding: "utf8", maxBuffer: 200 * 1024 * 1024 },
  );

  if (result.status !== 0) {
    throw new Error(`pdftotext falhou em ${pdfPath}: ${result.stderr}`);
  }

  return result.stdout;
}

async function main() {
  await mkdir(BOOKS_DIR, { recursive: true });

  for (const book of books) {
    const started = Date.now();
    process.stdout.write(`▶ ${book.title} ... `);

    const raw = pdfToText(join(PDF_DIR, book.pdf));

    // Limpa: remove \f (form-feed entre páginas) e linhas em branco em excesso.
    const cleaned = raw
      .replaceAll("\f", "\n\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();

    const markdown = `# ${book.title}\n\n${cleaned}\n`;
    await writeFile(join(BOOKS_DIR, `${book.id}.md`), markdown, "utf8");

    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    console.log(`${markdown.length} chars (${seconds}s)`);
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
