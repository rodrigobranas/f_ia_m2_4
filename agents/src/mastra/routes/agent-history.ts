import { registerApiRoute } from "@mastra/core/server";
import { HTTPException } from "hono/http-exception";

function decodeJwtUserId(authHeader: string | undefined): string {
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        throw new HTTPException(401, { message: "Missing or invalid Authorization header" });
    }
    const token = authHeader.slice("Bearer ".length).trim();
    const parts = token.split(".");
    if (parts.length !== 3) {
        throw new HTTPException(401, { message: "Invalid JWT format" });
    }
    let payload: Record<string, unknown>;
    try {
        const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = base64 + "===".slice((base64.length + 3) % 4);
        payload = JSON.parse(Buffer.from(padded, "base64").toString("utf-8"));
    } catch {
        throw new HTTPException(401, { message: "Invalid JWT payload" });
    }
    const userId = payload["userId"];
    if (typeof userId !== "string" || userId.length === 0) {
        throw new HTTPException(401, { message: "JWT missing userId" });
    }
    return userId;
}

export const listAgentThreadsRoute = registerApiRoute("/agents/:agentId/threads", {
    method: "GET",
    openapi: {
        summary: "List threads owned by the authenticated user for the given agent",
        tags: ["Agent History"],
    },
    handler: async (c) => {
        const userId = decodeJwtUserId(c.req.header("Authorization"));
        const agentId = c.req.param("agentId");
        const mastra = c.get("mastra");

        const agent = mastra.getAgentById(agentId);
        if (!agent) {
            throw new HTTPException(404, { message: `Agent '${agentId}' not found` });
        }

        const memory = await agent.getMemory();
        if (!memory) {
            throw new HTTPException(404, { message: "Agent has no memory configured" });
        }

        const result = await memory.listThreads({
            filter: { resourceId: userId },
            perPage: false,
            orderBy: { field: "updatedAt", direction: "DESC" },
        });

        return c.json(result);
    },
});

export const getAgentThreadMessagesRoute = registerApiRoute("/agents/:agentId/threads/:threadId/messages", {
    method: "GET",
    openapi: {
        summary: "Get messages for a thread, scoped to the authenticated user",
        tags: ["Agent History"],
    },
    handler: async (c) => {
        const userId = decodeJwtUserId(c.req.header("Authorization"));
        const agentId = c.req.param("agentId");
        const threadId = c.req.param("threadId");
        const mastra = c.get("mastra");

        const agent = mastra.getAgentById(agentId);
        if (!agent) {
            throw new HTTPException(404, { message: `Agent '${agentId}' not found` });
        }

        const memory = await agent.getMemory();
        if (!memory) {
            throw new HTTPException(404, { message: "Agent has no memory configured" });
        }

        const thread = await memory.getThreadById({ threadId });
        if (!thread) {
            throw new HTTPException(404, { message: "Thread not found" });
        }
        if (thread.resourceId !== userId) {
            throw new HTTPException(403, { message: "Forbidden" });
        }

        const { messages } = await memory.recall({
            threadId,
            perPage: false,
        });

        return c.json({ thread, messages });
    },
});
