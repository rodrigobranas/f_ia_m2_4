# Integração assistant-ui ↔ Mastra

Este documento descreve como o starter do `assistant-ui` foi integrado ao backend do Mastra (`http://localhost:4111`) para que:

1. As **threads existentes** em `GET /api/memory/threads?agentId=cx-agent&resourceId=cx-agent` apareçam na sidebar.
2. As **mensagens de cada thread** sejam carregadas via `GET /api/memory/threads/{threadId}/messages?agentId=cx-agent` ao clicar na thread, com suporte a tool-invocations e reasoning.

A comunicação durante a conversa (streaming) continua passando pelo transport existente em `http://localhost:4111/chat/cx-agent`.

---

## Arquivos tocados

| Arquivo | O quê |
|---|---|
| `lib/mastra-thread-adapter.tsx` | **Novo.** `RemoteThreadListAdapter` + `ThreadHistoryAdapter` que falam com a API de memória do Mastra. |
| `app/assistant.tsx` | Envolve o `useChatRuntime` com `useRemoteThreadListRuntime`, plugando o adapter. |

Nada mais foi alterado — o `Thread`, o `ThreadList` e o `ThreadListSidebar` continuam usando apenas as primitivas do assistant-ui.

---

## Passos da integração

### 1. Documentação consultada (Context7)

Consultas feitas no `/assistant-ui/assistant-ui` e `/mastra-ai/ui-dojo`:

- `RemoteThreadListAdapter` + `useRemoteThreadListRuntime` — modelo oficial para persistência de threads num backend externo.
- `ThreadHistoryAdapter.withFormat` — carregamento/persistência de mensagens por thread quando o runtime é `useChatRuntime` (AI SDK v6).
- `unstable_Provider` no `RemoteThreadListAdapter` — injeta o `history` adapter por thread via `RuntimeAdapterProvider`, lendo o `remoteId` ativo com `useAui()`.

### 2. Inspeção dos endpoints do Mastra

- `GET /api/memory/threads?agentId=cx-agent&resourceId=cx-agent`
  Retorna `{ threads: [{ id, resourceId, title, metadata, createdAt, updatedAt }], total, page, perPage, hasMore }`. Títulos podem vir com `**` (markdown).
- `GET /api/memory/threads/{threadId}/messages?agentId=cx-agent`
  Retorna `{ messages: [{ id, role, content: { format: 2, parts, content?, metadata? }, createdAt, threadId, resourceId }] }`. Parts incluem `text`, `reasoning`, `step-start` e `tool-invocation`.

### 3. `RemoteThreadListAdapter` — listagem de threads

`lib/mastra-thread-adapter.tsx`:

- `list()` — faz `GET .../api/memory/threads` e mapeia cada item Mastra para `{ remoteId: t.id, status: "regular", title: sanitizeTitle(t.title) }`. `sanitizeTitle` remove os `**` do markdown.
- `initialize(localId)` — devolve `{ remoteId: localId, externalId: undefined }`; o Mastra cria a thread automaticamente quando a primeira mensagem é enviada.
- `fetch(remoteId)` — faz `GET .../api/memory/threads/{id}` para refresh de uma thread.
- `delete(remoteId)` — chama `DELETE .../api/memory/threads/{id}` best-effort (`.catch(() => {})`).
- `rename` / `archive` / `unarchive` — no-op (Mastra não expõe esses endpoints aqui).
- `generateTitle` — retorna `createAssistantStream(async () => {})`; o Mastra gera título sozinho server-side.

### 4. `ThreadHistoryAdapter.withFormat` — carregamento de mensagens

Dentro do `unstable_Provider({ children })`:

- `useAui()` dá acesso ao store. `aui.threadListItem().getState().remoteId` é a thread ativa.
- `withFormat(fmt)` retorna um `GenericThreadHistoryAdapter<UIMessage>` cujo `load()`:
  1. Busca `GET .../api/memory/threads/{remoteId}/messages?agentId=cx-agent`.
  2. Ordena por `createdAt` ascendente.
  3. Converte cada `MastraMessage` em `UIMessage` (AI SDK v6) via `mastraMessageToUIMessage`.
  4. Encadeia linearmente via `parentId` apontando para o ID da mensagem anterior.
  5. Retorna `{ messages: MessageFormatItem<UIMessage>[] }` — **sem usar `fmt.decode`**, porque a origem (Mastra) tem formato próprio e já estamos entregando `UIMessage` direto.
- `append()` é no-op: o Mastra persiste server-side via o endpoint de chat (`/chat/cx-agent`).
- O `RuntimeAdapterProvider adapters={{ history }}` envolve `{children}` para que o `useChatRuntime` enxergue o adapter.

### 5. Conversão de parts Mastra → AI SDK v6

`mastraPartToUIPart`:

| Mastra | UIMessage v6 |
|---|---|
| `{ type: "text", text }` | `{ type: "text", text }` |
| `{ type: "reasoning", text }` | `{ type: "reasoning", text }` |
| `{ type: "step-start" }` | `{ type: "step-start" }` |
| `{ type: "tool-invocation", toolInvocation: { state, toolCallId, toolName, args, result } }` | `{ type: "dynamic-tool", toolName, toolCallId, state, input, output }` onde `state: "result"` → `"output-available"`, caso contrário `"input-available"` |

Fallback: se a mensagem não tiver `parts`, usa `msg.content.content` como um único part de texto.

### 6. Composição do runtime

`app/assistant.tsx`:

```tsx
const runtime = useRemoteThreadListRuntime({
  runtimeHook: () =>
    useChatRuntime({
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
      transport: new AssistantChatTransport({
        api: "http://localhost:4111/chat/cx-agent",
      }),
    }),
  adapter: mastraThreadListAdapter,
});
```

`useRemoteThreadListRuntime` cuida do ciclo de vida de threads (lista, seleção, criação) e instancia um `useChatRuntime` por thread. Quando a thread ativa muda, o `unstable_Provider` re-injeta o `history` adapter, que dispara o `load()` e popula a UI com as mensagens daquela thread no Mastra.

---

## Como validar

1. Suba o Mastra em `localhost:4111` com o agente `cx-agent` e threads/mensagens existentes para `resourceId = cx-agent`.
2. Rode `npm run dev` no diretório `assistant-ui/` (Next.js, default em `localhost:3000`).
3. Abra `http://localhost:3000`:
   - A sidebar lista todas as threads do Mastra (títulos com `**` aparecem limpos).
   - Clicar numa thread carrega as mensagens (texto, reasoning quando houver, e tool calls renderizadas pelo `tool-fallback`/`tool-group` do starter).

---

## Limitações conhecidas / próximos passos

- **Continuação de thread existente:** o `AssistantChatTransport` aponta para `localhost:4111/chat/cx-agent`, mas hoje não injeta o `threadId` da thread ativa no body. Dependendo de como esse endpoint estiver configurado no Mastra, mandar uma mensagem numa thread já existente pode criar uma thread nova em vez de continuar a atual. Solução: customizar o transport com `prepareSendMessagesRequest` para incluir `memory: { thread: <remoteId>, resource: "cx-agent" }`.
- **Rename / archive / unarchive:** stub. Se o Mastra expor endpoints equivalentes (`PATCH /api/memory/threads/{id}`), basta plugar.
- **Generate title:** o Mastra já gera título server-side; o adapter devolve um stream vazio para não duplicar.
- **Branching:** o `parentId` é linear (cada mensagem aponta para a anterior). Se o Mastra começar a expor árvore de mensagens, ajustar o mapeamento.
- **Agentes múltiplos:** hoje o `MASTRA_AGENT_ID` está fixo em `"cx-agent"`. Para suportar troca de agente como na app `application/frontend/src/App.tsx`, parametrizar o adapter (factory) e recriar o runtime quando o agente mudar.

---

## Referências

- assistant-ui — Custom backend / RemoteThreadListAdapter: `https://www.assistant-ui.com/docs/runtimes/concepts/threads`
- assistant-ui — Custom persistence adapter (`unstable_Provider` + `withFormat`): `https://www.assistant-ui.com/docs/integrations/persistence/custom-adapter`
- Mastra UI Dojo (referência de integração via `useExternalStoreRuntime`): `https://github.com/mastra-ai/ui-dojo`
- Mastra Memory API: `http://localhost:4111/api/memory/threads`, `/api/memory/threads/{id}/messages`
