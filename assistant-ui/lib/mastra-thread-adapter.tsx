"use client";

import {
  RuntimeAdapterProvider,
  useAui,
  type RemoteThreadListAdapter,
  type ThreadHistoryAdapter,
} from "@assistant-ui/react";
import { createAssistantStream } from "assistant-stream";
import { useMemo } from "react";

const MASTRA_API_BASE = "http://localhost:4111";
export const MASTRA_AGENT_ID = "cx-agent";

type MastraThread = {
  id: string;
  resourceId: string;
  title: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

type MastraThreadsResponse = {
  threads: MastraThread[];
  total: number;
  page: number;
  perPage: number;
  hasMore: boolean;
};

type MastraTextPart = {
  type: "text";
  text: string;
  providerMetadata?: Record<string, unknown>;
};

type MastraToolInvocationPart = {
  type: "tool-invocation";
  toolInvocation: {
    state: "call" | "partial-call" | "result";
    toolCallId: string;
    toolName: string;
    args: unknown;
    result?: unknown;
  };
};

type MastraStepStartPart = { type: "step-start"; model?: string };

type MastraReasoningPart = { type: "reasoning"; text: string };

type MastraPart =
  | MastraTextPart
  | MastraToolInvocationPart
  | MastraStepStartPart
  | MastraReasoningPart
  | { type: string; [key: string]: unknown };

type MastraMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: {
    format: number;
    parts: MastraPart[];
    content?: string;
    metadata?: Record<string, unknown>;
  };
  createdAt: string;
  threadId: string;
  resourceId: string;
};

type MastraMessagesResponse = {
  messages: MastraMessage[];
};

type UIMessagePart =
  | { type: "text"; text: string }
  | { type: "reasoning"; text: string }
  | { type: "step-start" }
  | {
      type: "dynamic-tool";
      toolName: string;
      toolCallId: string;
      state: "input-available" | "output-available";
      input: unknown;
      output?: unknown;
    };

type UIMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  parts: UIMessagePart[];
  metadata?: Record<string, unknown>;
};

function sanitizeTitle(title: string | null | undefined): string | undefined {
  if (!title) return undefined;
  const cleaned = title.replace(/\*+/g, "").trim();
  return cleaned || undefined;
}

function threadsUrl() {
  const params = new URLSearchParams({
    agentId: MASTRA_AGENT_ID,
    resourceId: MASTRA_AGENT_ID,
  });
  return `${MASTRA_API_BASE}/api/memory/threads?${params.toString()}`;
}

function threadUrl(threadId: string) {
  const params = new URLSearchParams({ agentId: MASTRA_AGENT_ID });
  return `${MASTRA_API_BASE}/api/memory/threads/${threadId}?${params.toString()}`;
}

function messagesUrl(threadId: string) {
  const params = new URLSearchParams({ agentId: MASTRA_AGENT_ID });
  return `${MASTRA_API_BASE}/api/memory/threads/${threadId}/messages?${params.toString()}`;
}

function mastraPartToUIPart(part: MastraPart): UIMessagePart | null {
  switch (part.type) {
    case "text":
      return { type: "text", text: (part as MastraTextPart).text };
    case "reasoning":
      return { type: "reasoning", text: (part as MastraReasoningPart).text };
    case "step-start":
      return { type: "step-start" };
    case "tool-invocation": {
      const ti = (part as MastraToolInvocationPart).toolInvocation;
      const hasResult = ti.state === "result";
      return {
        type: "dynamic-tool",
        toolName: ti.toolName,
        toolCallId: ti.toolCallId,
        state: hasResult ? "output-available" : "input-available",
        input: ti.args,
        ...(hasResult ? { output: ti.result } : {}),
      };
    }
    default:
      return null;
  }
}

function mastraMessageToUIMessage(msg: MastraMessage): UIMessage {
  const parts: UIMessagePart[] = [];
  for (const p of msg.content?.parts ?? []) {
    const converted = mastraPartToUIPart(p);
    if (converted) parts.push(converted);
  }
  if (parts.length === 0 && msg.content?.content) {
    parts.push({ type: "text", text: msg.content.content });
  }
  return {
    id: msg.id,
    role: msg.role,
    parts,
    metadata: msg.content?.metadata,
  };
}

export const mastraThreadListAdapter: RemoteThreadListAdapter = {
  async list() {
    const res = await fetch(threadsUrl());
    if (!res.ok) throw new Error(`Failed to list threads: HTTP ${res.status}`);
    const data: MastraThreadsResponse = await res.json();
    return {
      threads: data.threads.map((t) => ({
        remoteId: t.id,
        status: "regular" as const,
        title: sanitizeTitle(t.title),
      })),
    };
  },

  async initialize(localId) {
    return { remoteId: localId, externalId: undefined };
  },

  async rename() {},

  async archive() {},

  async unarchive() {},

  async delete(remoteId) {
    await fetch(threadUrl(remoteId), { method: "DELETE" }).catch(() => {});
  },

  async fetch(remoteId) {
    const res = await fetch(threadUrl(remoteId));
    if (!res.ok) throw new Error(`Failed to fetch thread: HTTP ${res.status}`);
    const t: MastraThread = await res.json();
    return {
      remoteId: t.id,
      status: "regular",
      title: sanitizeTitle(t.title),
    };
  },

  async generateTitle() {
    return createAssistantStream(async () => {});
  },

  unstable_Provider({ children }) {
    const aui = useAui();
    const history = useMemo<ThreadHistoryAdapter>(
      () => ({
        async load() {
          return { headId: null, messages: [] };
        },
        async append() {},
        withFormat: (fmt) => ({
          async load() {
            const { remoteId } = aui.threadListItem().getState();
            if (!remoteId) return { messages: [] };
            const res = await fetch(messagesUrl(remoteId));
            if (!res.ok) return { messages: [] };
            const data: MastraMessagesResponse = await res.json();
            const sorted = [...data.messages].sort(
              (a, b) =>
                new Date(a.createdAt).getTime() -
                new Date(b.createdAt).getTime(),
            );

            let parentId: string | null = null;
            const items = sorted.map((m) => {
              const message = mastraMessageToUIMessage(m) as never;
              const item = { parentId, message };
              parentId = m.id;
              return item;
            });
            return { messages: items };
          },
          async append() {
            // Mastra persists messages server-side via the chat endpoint.
          },
        }),
      }),
      [aui],
    );
    return (
      <RuntimeAdapterProvider adapters={{ history }}>
        {children}
      </RuntimeAdapterProvider>
    );
  },
};
