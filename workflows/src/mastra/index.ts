import { Mastra } from "@mastra/core";
import { programmingBooksAgent } from "./agents";
import { join } from "node:path";
import { DATA_DIR } from "../lib";
import { LibSQLStore } from "@mastra/libsql";
import { studyBookWorkflow } from "./workflows/study-book";

export const mastra = new Mastra({
  agents: { programmingBooksAgent },
  storage: new LibSQLStore({
    id: "mastra-storage",
    url: `file:${join(DATA_DIR, "mastra.db")}`,
  }),
  workflows: { studyBookWorkflow },
});
