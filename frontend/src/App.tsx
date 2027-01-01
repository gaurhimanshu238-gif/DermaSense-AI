
import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type Sender = 'user' | 'ai'
type Message = { id: string; text: string; sender: Sender }
type Conversation = { id: string; title: string; messages: Message[] }

const STORAGE_KEY = 'dermasense_conversations'

const API_BASE_URL =
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1'
    ? 'http://127.0.0.1:8000'
    : 'https://dermasense-ai-8zma.onrender.com'

const makeId = () =>
  `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      return saved ? JSON.parse(saved) as Conversation[] : []
    } catch {
      return []
    }
  })

  const [activeId, setActiveId] = useState('')
  const [input, setInput] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const messageEndRef = useRef<HTMLDivElement>(null)

  const activeConversation = useMemo(
    () => conversations.find(c => c.id === activeId) ?? null,
    [conversations, activeId]
  )

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations))
  }, [conversations])

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeConversation?.messages, isLoading])

  const createNewChat = () => {
    const conversation: Conversation = {
      id: makeId(),
      title: 'New chat',
      messages: []
    }

    setConversations(previous => [conversation, ...previous])
    setActiveId(conversation.id)
    setInput('')
    setEditingId(null)
    setShowHistory(false)
  }

  const sendMessage = async () => {
    const text = input.trim()
    if (!text || isLoading) return

    const current = activeConversation
    const conversationId = current?.id ?? makeId()
    const previousMessages = current?.messages ?? []

    const editIndex = editingId
      ? previousMessages.findIndex(m => m.id === editingId)
      : -1

    const isEditing = editIndex >= 0
    const baseMessages = isEditing
      ? previousMessages.slice(0, editIndex)
      : previousMessages

    const userMessage: Message = isEditing
      ? { ...previousMessages[editIndex], text }
      : { id: makeId(), text, sender: 'user' }

    const history = baseMessages.map(message => ({
      role: message.sender === 'ai' ? 'assistant' : 'user',
      content: message.text
    }))

    const conversation: Conversation = {
      id: conversationId,
      title:
        !current || !current.title || current.title === 'New chat'
          ? text.slice(0, 32)
          : current.title,
      messages: [...baseMessages, userMessage]
    }

    setConversations(previous => {
      const exists = previous.some(c => c.id === conversationId)
      return exists
        ? previous.map(c => c.id === conversationId ? conversation : c)
        : [conversation, ...previous]
    })

    setActiveId(conversationId)
    setInput('')
    setEditingId(null)
    setShowHistory(false)
    setIsLoading(true)

    try {
      const response = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          history: history.slice(-10)
        })
      })

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          data?.detail || `Server error (${response.status})`
        )
      }

      if (!data?.reply) {
        throw new Error('AI returned an empty response.')
      }

      const aiMessage: Message = {
        id: makeId(),
        text: data.reply,
        sender: 'ai'
      }

      setConversations(previous =>
        previous.map(c =>
          c.id === conversationId
            ? { ...c, messages: [...baseMessages, userMessage, aiMessage] }
            : c
        )
      )
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : 'Connection failed'

      const errorMessage: Message = {
        id: makeId(),
        text: `DermaSense AI: ${detail}. Please check your internet connection and backend service.`,
        sender: 'ai'
      }

      setConversations(previous =>
        previous.map(c =>
          c.id === conversationId
            ? { ...c, messages: [...baseMessages, userMessage, errorMessage] }
            : c
        )
      )
    } finally {
      setIsLoading(false)
    }
  }

  const editMessage = (message: Message) => {
    if (isLoading) return
    setEditingId(message.id)
    setInput(message.text)
    inputRef.current?.focus()
  }

  const copyMessage = async (message: Message) => {
    try {
      await navigator.clipboard.writeText(message.text)
      setCopiedId(message.id)
      window.setTimeout(() => setCopiedId(null), 1500)
    } catch {
      setCopiedId(null)
    }
  }

  const deleteConversation = (id: string) => {
    const remaining = conversations.filter(c => c.id !== id)
    setConversations(remaining)
    if (activeId === id) setActiveId(remaining[0]?.id ?? '')
  }

  const openSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <div className="app">
      <nav className="navbar">
        <div className="logo">DermaSense<span> AI</span></div>
        <div className="nav-links">
          <button className="nav-btn" onClick={() => openSection('home')}>Home</button>
          <button className="nav-btn" onClick={() => openSection('about')}>About</button>
          <button className="nav-btn" onClick={() => openSection('features')}>Features</button>
          <button className="nav-btn" onClick={() => openSection('assistant')}>AI Assistant</button>
        </div>
      </nav>

      <main className="main-layout" id="home">
        <div className="left-content">
          <section className="hero">
            <div className="hero-content">
              <span className="tag">SMARTER SKINCARE STARTS HERE</span>
              <h1>
                Understand Your Skin.
                <br />
                <span>Care With Confidence.</span>
              </h1>
              <p className="description">
                Explore skin health and skincare with simple,
                educational guidance from DermaSense AI.
              </p>
              <button className="main-btn" onClick={() => openSection('assistant')}>
                Explore AI Assistant
              </button>
              <p className="note">
                Educational information only — not a medical diagnosis.
              </p>
            </div>

            <div className="hero-card">
              <div className="card-icon">✦</div>
              <h3>Your skin, explained simply.</h3>
              <div className="card-line" />
              <div className="card-line short" />
              <div className="card-bottom">SKIN KNOWLEDGE • HEALTHY HABITS</div>
            </div>
          </section>

          <section className="about-section" id="about">
            <span className="tag">ABOUT DERMASENSE</span>
            <h2>Skin knowledge made easier</h2>
            <p className="description">
              DermaSense AI is an educational skincare assistant
              designed to make basic skin science and skincare
              concepts easier to understand.
            </p>
          </section>

          <section className="features" id="features">
            <span className="tag">WHAT YOU CAN EXPLORE</span>
            <h2>Features</h2>
            <div className="feature-grid">
              <div className="feature">
                <span>✦</span>
                <h3>Skin Education</h3>
                <p>Learn about common skin topics and how skin works.</p>
              </div>
              <div className="feature">
                <span>◈</span>
                <h3>Skincare Basics</h3>
                <p>Understand cleansing, moisturising, and sun protection.</p>
              </div>
              <div className="feature">
                <span>⌕</span>
                <h3>AI Chat Assistant</h3>
                <p>Ask general educational questions in a simple chat.</p>
              </div>
            </div>
          </section>
        </div>

        <aside className="right-chat" id="assistant">
          <section className="chat-section">
            <h2>DermaSense AI Assistant</h2>
            <p className="chat-intro">
              Ask a question about skin health or skincare basics.
            </p>

            <div className="chat-history-controls">
              <button
                className="history-button"
                onClick={() => setShowHistory(value => !value)}
              >
                Old Chats ▾
              </button>
              <button className="new-chat-button" onClick={createNewChat}>
                + New Chat
              </button>
            </div>

            {showHistory && (
              <div className="chat-history-list">
                {conversations.length === 0 ? (
                  <p>No previous chats yet.</p>
                ) : (
                  conversations.map(conversation => (
                    <div className="history-item" key={conversation.id}>
                      <button onClick={() => {
                        setActiveId(conversation.id)
                        setShowHistory(false)
                      }}>
                        {conversation.title || 'New chat'}
                      </button>
                      <button
                        aria-label="Delete chat"
                        onClick={() => deleteConversation(conversation.id)}
                      >
                        ×
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="chat-box">
              {!activeConversation || activeConversation.messages.length === 0 ? (
                <div className="chat-welcome">
                  <div className="card-icon">✦</div>
                  <h3>Hello! How can I help?</h3>
                  <p>
                    Ask me about acne, sunscreen, skin types,
                    moisturisers, or skin science.
                  </p>
                </div>
              ) : (
                <div className="message-list">
                  {activeConversation.messages.map(message => (
                    <div
                      className={`message-item ${
                        message.sender === 'ai' ? 'ai-message-item' : 'user-message'
                      }`}
                      key={message.id}
                    >
                      {message.sender === 'ai' && (
                        <div className="ai-label">DermaSense AI</div>
                      )}
                      <div className={
                        message.sender === 'ai' ? 'ai-message' : 'user-message-bubble'
                      }>
                        {message.text}
                      </div>
                      <div className="message-actions">
                        <button
                          className="message-menu-icon"
                          onClick={() => copyMessage(message)}
                        >
                          {copiedId === message.id ? 'Copied' : 'Copy'}
                        </button>
                        {message.sender === 'user' && (
                          <button
                            className="message-menu-icon"
                            onClick={() => editMessage(message)}
                            disabled={isLoading}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {isLoading && (
                    <div className="message-item ai-message-item">
                      <div className="ai-label">DermaSense AI</div>
                      <div className="ai-message">Thinking...</div>
                    </div>
                  )}
                  <div ref={messageEndRef} />
                </div>
              )}
            </div>

            {editingId && (
              <div className="editing-note">
                Editing message
                <button onClick={() => {
                  setEditingId(null)
                  setInput('')
                }}>
                  Cancel
                </button>
              </div>
            )}

            <div className="chat-input">
              <input
                ref={inputRef}
                value={input}
                onChange={event => setInput(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') void sendMessage()
                }}
                placeholder="Ask a skin-related question..."
                aria-label="Type your message"
                disabled={isLoading}
              />
              <button onClick={() => void sendMessage()} disabled={isLoading}>
                {isLoading ? 'Thinking...' : 'Send'}
              </button>
            </div>

            <p className="chat-disclaimer">
              DermaSense AI provides general educational information,
              not diagnosis or medical treatment.
            </p>
          </section>
        </aside>
      </main>

      <footer className="footer">
        © {new Date().getFullYear()} DermaSense AI. Educational use only.
      </footer>
    </div>
  )
}

export default App
