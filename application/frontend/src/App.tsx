import { useEffect, useRef, useState } from 'react'
import { MessageCircle, Plus, Search, Send } from 'lucide-react'
import { Streamdown } from 'streamdown'

type Thread = {
  id: string
  resourceId: string
  title: string
  metadata: Record<string, unknown> | null
  createdAt: string
  updatedAt: string
}

type Message = {
  id: string
  role: 'user' | 'assistant'
  content: { content?: string } & Record<string, unknown>
  createdAt: string
  threadId: string
  resourceId: string
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatDate(iso: string) {
  const date = new Date(iso)
  const now = new Date()
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()

  if (sameDay) {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  }

  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function getInitials(title: string) {
  const cleaned = title.replace(/\*+/g, '').trim()
  if (!cleaned) return '?'
  const words = cleaned.split(/\s+/).filter(Boolean)
  const letters = (words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')
  return letters.toUpperCase() || '?'
}

const AGENTS = ['cx-agent', 'weather-agent'] as const
type AgentId = (typeof AGENTS)[number]

function App() {
  const [threads, setThreads] = useState<Thread[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [agentId, setAgentId] = useState<AgentId>('cx-agent')
  const [messages, setMessages] = useState<Message[] | null>(null)
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [messagesError, setMessagesError] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [isNewChat, setIsNewChat] = useState(false)

  function startNewChat() {
    setSelectedId(null)
    setIsNewChat(true)
    setMessages([])
    setMessagesError(null)
    setInput('')
  }
  const messagesEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (messages && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ block: 'end' })
    }
  }, [messages])

  async function loadMessages(threadId: string) {
    setMessagesLoading(true)
    setMessagesError(null)
    try {
      const res = await fetch(
        `http://localhost:4111/api/memory/threads/${threadId}/messages?agentId=${agentId}`,
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      setMessages(data.messages ?? [])
    } catch (err) {
      setMessagesError(err instanceof Error ? err.message : String(err))
    } finally {
      setMessagesLoading(false)
    }
  }

  async function loadThreads() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(
        `http://localhost:4111/api/memory/threads?agentId=${agentId}&resourceId=${agentId}`,
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      setThreads(data.threads ?? [])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleSend() {
    const text = input.trim()
    if (!text || sending) return

    const hasMessages = messages !== null && messages.length > 0
    const threadId = hasMessages && selectedId ? selectedId : crypto.randomUUID()
    const isNewThread = !hasMessages

    setSending(true)
    try {
      const res = await fetch(
        `http://localhost:4111/api/agents/${agentId}/stream`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memory: { thread: threadId, resource: agentId },
            messages: [{ role: 'user', content: text }],
          }),
        },
      )
      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      const reader = res.body?.getReader()
      if (reader) {
        while (true) {
          const { done } = await reader.read()
          if (done) break
        }
      }

      setInput('')

      if (isNewThread) {
        setIsNewChat(false)
        setSelectedId(threadId)
        await loadThreads()
      } else {
        await loadMessages(threadId)
        await loadThreads()
      }
    } catch (err) {
      setMessagesError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
    }
  }

  useEffect(() => {
    setSelectedId(null)
    setIsNewChat(false)
    loadThreads()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId])

  useEffect(() => {
    if (!selectedId) {
      setMessages(null)
      setMessagesError(null)
      return
    }
    loadMessages(selectedId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, agentId])

  return (
    <div className="flex h-screen bg-background text-foreground">
      <aside className="w-96 border-r border-border flex flex-col">
        <div className="p-4 border-b border-border">
          <h1 className="text-lg font-semibold flex items-center gap-2">
            <MessageCircle className="w-5 h-5" />
            Conversas
            {!loading && !error && (
              <span className="ml-auto text-xs text-muted-foreground font-normal">
                {threads.length}
              </span>
            )}
          </h1>
          <div className="mt-3">
            <label htmlFor="agent-select" className="text-xs text-muted-foreground">
              Agente
            </label>
            <select
              id="agent-select"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value as AgentId)}
              className="mt-1 w-full px-3 py-2 text-sm rounded-md bg-secondary text-secondary-foreground border border-border focus:outline-none focus:ring-2 focus:ring-ring"
            >
              {AGENTS.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-3 relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar conversa..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-md bg-secondary text-secondary-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <button
            onClick={startNewChat}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" />
            Nova mensagem
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading && (
            <div className="p-4 text-sm text-muted-foreground">Carregando...</div>
          )}
          {error && (
            <div className="p-4 text-sm text-destructive">Erro: {error}</div>
          )}
          {!loading && !error && threads.length === 0 && (
            <div className="p-4 text-sm text-muted-foreground">
              Nenhuma conversa encontrada.
            </div>
          )}
          {!loading &&
            !error &&
            threads.map((thread) => {
              const isSelected = thread.id === selectedId
              const title = thread.title.replace(/\*+/g, '').trim() || '(sem título)'
              return (
                <button
                  key={thread.id}
                  onClick={() => {
                    setIsNewChat(false)
                    setSelectedId(thread.id)
                  }}
                  className={`w-full text-left px-4 py-3 border-b border-border flex gap-3 items-start hover:bg-accent transition-colors ${
                    isSelected ? 'bg-accent' : ''
                  }`}
                >
                  <div className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-sm font-medium flex-shrink-0">
                    {getInitials(title)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-sm font-medium truncate">{title}</h2>
                      <span className="text-xs text-muted-foreground flex-shrink-0">
                        {formatDate(thread.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {thread.resourceId}
                    </p>
                  </div>
                </button>
              )
            })}
        </div>
      </aside>

      <main className="flex-1 flex flex-col overflow-hidden">
        {!selectedId && !isNewChat && (
          <div className="flex-1 flex items-center justify-center text-muted-foreground">
            <div className="text-center">
              <MessageCircle className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p className="text-sm">Selecione uma conversa para visualizar</p>
            </div>
          </div>
        )}
        {(selectedId || isNewChat) && (
          <>
            <div className="p-4 border-b border-border">
              <h2 className="text-sm font-medium">
                {isNewChat ? 'Nova mensagem' : 'Mensagens'}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {isNewChat ? agentId : selectedId}
              </p>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {messagesLoading && (
                <div className="text-sm text-muted-foreground">Carregando...</div>
              )}
              {messagesError && (
                <div className="text-sm text-destructive">Erro: {messagesError}</div>
              )}
              {!messagesLoading && !messagesError && messages !== null && (
                <div className="flex flex-col gap-3 max-w-3xl mx-auto">
                  {messages.length === 0 && (
                    <div className="text-sm text-muted-foreground text-center">
                      Nenhuma mensagem nesta conversa.
                    </div>
                  )}
                  {messages.map((msg, index) => {
                    const isLast = index === messages.length - 1
                    const isUser = msg.role === 'user'
                    const text = msg.content?.content ?? ''
                    return (
                      <div
                        key={msg.id}
                        ref={isLast ? messagesEndRef : undefined}
                        className={`flex flex-col ${
                          isUser ? 'items-end' : 'items-start'
                        }`}
                      >
                        <span className="text-xs text-muted-foreground mb-1 px-1">
                          {isUser ? 'User' : 'Assistant'}
                        </span>
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm break-words prose prose-sm dark:prose-invert max-w-none ${
                            isUser
                              ? 'bg-primary text-primary-foreground rounded-br-sm prose-invert'
                              : 'bg-secondary text-secondary-foreground rounded-bl-sm'
                          }`}
                        >
                          <Streamdown>{text}</Streamdown>
                        </div>
                        <span className="text-[10px] text-muted-foreground mt-1 px-1">
                          {formatTime(msg.createdAt)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSend()
              }}
              className="p-4 border-t border-border flex gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Digite sua mensagem..."
                disabled={sending}
                className="flex-1 px-3 py-2 text-sm rounded-md bg-secondary text-secondary-foreground placeholder:text-muted-foreground border border-border focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm rounded-md bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                Enviar
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  )
}

export default App
