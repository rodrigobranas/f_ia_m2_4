import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { LibSQLStore } from '@mastra/libsql';
import { DuckDBStore } from "@mastra/duckdb";
import { MastraCompositeStore } from '@mastra/core/storage';
import { Observability, DefaultExporter, CloudExporter, SensitiveDataFilter } from '@mastra/observability';
import { weatherWorkflow } from './workflows/weather-workflow';
import { weatherAgent } from './agents/weather-agent';
import { toolCallAppropriatenessScorer, completenessScorer, translationScorer } from './scorers/weather-scorer';
import { cxAgent } from './agents/cx-agent';
import { PostgresStore } from '@mastra/pg';
import { chatRoute } from '@mastra/ai-sdk';
import { listAgentThreadsRoute, getAgentThreadMessagesRoute } from './routes/agent-history';
import { greetingScorer } from './scorers/cx-scorer';

const pgStorage = new PostgresStore({
  id: "pg-storage",
  connectionString: process.env.MASTRA_DATABASE_URL
});

export const mastra = new Mastra({
  workflows: { weatherWorkflow },
  agents: { 
    cxAgent,
    weatherAgent 
  },
  scorers: { toolCallAppropriatenessScorer, completenessScorer, translationScorer, greetingScorer },
  storage: pgStorage,
  logger: new PinoLogger({
    name: 'Mastra',
    level: 'info',
  }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: 'mastra',
        exporters: [
          new DefaultExporter(), // Persists traces to storage for Mastra Studio
          new CloudExporter(), // Sends traces to Mastra Cloud (if MASTRA_CLOUD_ACCESS_TOKEN is set)
        ],
        spanOutputProcessors: [
          new SensitiveDataFilter(), // Redacts sensitive data like passwords, tokens, keys
        ],
      },
    },
  }),
  server: {
    cors: {
      origin: "http://localhost:3000"
    },
    apiRoutes: [
      chatRoute({ path: "/chat/:agentId" }),
      listAgentThreadsRoute,
      getAgentThreadMessagesRoute
    ]
  }
});
