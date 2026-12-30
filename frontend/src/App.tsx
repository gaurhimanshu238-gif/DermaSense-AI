
import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type Sender = 'user' | 'ai'
type Message = { id: string; text: string; sender: Sender }
type Conversation = { id: string; title: string; messages: Message[] }

const STORAGE_KEY = 'dermasense_conversations'

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

function getEducationalAnswer(question: string): string {
  const q = question.toLowerCase().trim()

  if (/^(hi|hello|hey|hii|namaste)\b/.test(q)) {
    return 'Hello! I am DermaSense AI. You can ask me general educational questions about skin, skincare ingredients, sunscreen, skin types, and healthy skincare habits.'
  }
  if (q.includes('acne') || q.includes('pimple') || q.includes('pimples')) {
    return 'Acne is a common skin condition that can happen when pores become blocked by oil and dead skin cells. Gentle cleansing, avoiding harsh scrubbing, and choosing products labelled non-comedogenic may help. Persistent or painful acne should be discussed with a qualified dermatologist.'
  }
  if (q.includes('sunscreen') || q.includes('spf') || q.includes('sun protection')) {
    return 'Sunscreen helps protect skin from ultraviolet (UV) radiation. Broad-spectrum SPF 30 or higher is a commonly recommended option. Apply it as directed on the label and reapply during extended outdoor exposure, especially after swimming or sweating.'
  }
  if (q.includes('oily skin')) {
    return 'Oily skin produces more sebum, the natural oil made by sebaceous glands. A gentle cleanser and lightweight, non-comedogenic moisturiser are common skincare choices. Avoid over-washing or harsh scrubbing, which can irritate the skin.'
  }
  if (q.includes('dry skin')) {
    return 'Dry skin may feel rough, tight, or flaky because it has less moisture in its outer layer. Gentle cleansing and a moisturiser can support the skin barrier. Very hot water and strongly fragranced products may irritate some people.'
  }
  if (q.includes('skin barrier')) {
    return 'The skin barrier is the outer protective layer of the skin. It helps reduce water loss and protects against irritants. Gentle cleansing, moisturising, and avoiding excessive exfoliation can help support it.'
  }
  if (q.includes('sensitive skin')) {
    return 'Sensitive skin can react easily to products, weather, or friction. Fragrance-free, gentle products may be easier to tolerate. Introduce products cautiously and seek professional advice if reactions are frequent or severe.'
  }
  if (q.includes('blackhead') || q.includes('whitehead') || q.includes('pores')) {
    return 'Blackheads and whiteheads are types of comedones, which form when a pore becomes blocked. Pores are normal structures in the skin and cannot be permanently removed. Avoid squeezing or harsh scrubbing.'
  }
  if (q.includes('routine') || q.includes('skincare') || q.includes('skin care')) {
    return 'A simple skincare routine often includes gentle cleansing, moisturising, and daytime sun protection. Keep the routine comfortable and avoid adding many new products at once. Individual needs can differ.'
  }
  if (q.includes('moistur') || q.includes('hydration')) {
    return 'Moisturisers help reduce water loss from the skin and support the skin barrier. Ingredients such as glycerin and hyaluronic acid are humectants, while occlusive ingredients help slow water loss.'
  }
  if (q.includes('retinol') || q.includes('retinoid')) {
    return 'Retinol is a vitamin A derivative used in some skincare products. It can irritate skin, so product suitability depends on age, skin sensitivity, and other factors. Ask a qualified healthcare professional before using active treatments.'
  }
  if (q.includes('vitamin c')) {
    return 'Vitamin C is an antioxidant used in some skincare products. Formulations vary, and some may irritate sensitive skin. Product labels and professional guidance can help determine whether a product is suitable.'
  }
  if (q.includes('melanin')) {
    return 'Melanin is a natural pigment produced by cells called melanocytes. It contributes to the colour of skin, hair, and eyes and helps absorb some ultraviolet radiation.'
  }
  if (q.includes('collagen')) {
    return 'Collagen is a structural protein found in skin and many other tissues. It contributes to skin strength and structure. The body naturally changes collagen production over time.'
  }
  if (q.includes('eczema')) {
    return 'Eczema is a group of conditions that can cause itchy, inflamed, or dry skin. It can have different triggers and levels of severity. A healthcare professional can help with diagnosis and care.'
  }
  if (q.includes('rosacea')) {
    return 'Rosacea is a long-term skin condition that may cause facial redness and other symptoms. Triggers vary from person to person. A dermatologist can help identify suitable care options.'
  }
  if (q.includes('skin type')) {
    return 'Commonly described skin types include normal, dry, oily, combination, and sensitive. Skin can also change with weather, age, environment, and products. These labels are general guides rather than medical diagnoses.'
  }
  if (q.includes('exfoliat')) {
    return 'Exfoliation removes some dead skin cells from the surface. Too much exfoliation can irritate the skin and affect its protective barrier. Gentle care is generally preferable to aggressive scrubbing.'
  }

  return 'I can help with general educational information about skin and skincare. Try asking about acne, oily or dry skin, sunscreen, skin barriers, moisturisers, skin types, pores, melanin, collagen, or common skincare ingredients. I cannot diagnose a skin condition or replace advice from a dermatologist.'
}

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

  const inputRef = useRef<HTMLInputElement>(null)
  const messageEndRef = useRef<HTMLDivElement>(null)

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeId) ?? null,
    [conversations, activeId],
  )

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations))
  }, [conversations])

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeConversation?.messages])

  const createNewChat = () => {
    const conversation: Conversation = {
      id: makeId(),
      title: 'New chat',
      messages: [],
    }

    setConversations((previous) => [conversation, ...previous])
    setActiveId(conversation.id)
    setInput('')
    setEditingId(null)
    setShowHistory(false)
  }

  const sendMessage = () => {
    const text = input.trim()
    if (!text) return

    if (editingId && activeConversation) {
      const updatedMessages = activeConversation.messages.map((message) =>
        message.id === editingId ? { ...message, text } : message,
      )

      const userIndex = updatedMessages.findIndex(
        (message) => message.id === editingId,
      )

      const withoutFollowingAI = updatedMessages.slice(0, userIndex + 1)

      const answer: Message = {
        id: makeId(),
        text: getEducationalAnswer(text),
        sender: 'ai',
      }

      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === activeId
            ? {
                ...conversation,
                title: text.slice(0, 32),
                messages: [...withoutFollowingAI, answer],
              }
            : conversation,
        ),
      )

      setEditingId(null)
      setInput('')
      return
    }

    const userMessage: Message = {
      id: makeId(),
      text,
      sender: 'user',
    }

    const aiMessage: Message = {
      id: makeId(),
      text: getEducationalAnswer(text),
      sender: 'ai',
    }

    if (!activeConversation) {
      const conversation: Conversation = {
        id: makeId(),
        title: text.slice(0, 32),
        messages: [userMessage, aiMessage],
      }

      setConversations((previous) => [conversation, ...previous])
      setActiveId(conversation.id)
    } else {
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === activeId
            ? {
                ...conversation,
                title:
                  conversation.messages.length === 0
                    ? text.slice(0, 32)
                    : conversation.title,
                messages: [
                  ...conversation.messages,
                  userMessage,
                  aiMessage,
                ],
              }
            : conversation,
        ),
      )
    }

    setInput('')
  }

  const editMessage = (message: Message) => {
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
    const remaining = conversations.filter(
      (conversation) => conversation.id !== id,
    )

    setConversations(remaining)

    if (activeId === id) {
      setActiveId(remaining[0]?.id ?? '')
    }
  }

  const openSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({
      behavior: 'smooth',
    })
  }

  return (
    <div className="app">
      <nav className="navbar">
        <div className="logo">
          DermaSense<span> AI</span>
        </div>

        <div className="nav-links">
          <button className="nav-btn" onClick={() => openSection('home')}>
            Home
          </button>

          <button className="nav-btn" onClick={() => openSection('about')}>
            About
          </button>

          <button className="nav-btn" onClick={() => openSection('features')}>
            Features
          </button>

          <button className="nav-btn" onClick={() => openSection('assistant')}>
            AI Assistant
          </button>
        </div>
      </nav>

      <main className="main-layout" id="home">
        <div className="left-content">
          <section className="hero">
            <div className="hero-content">
              <span className="tag">
                SMARTER SKINCARE STARTS HERE
              </span>

              <h1>
                Understand Your Skin.
                <br />
                <span>Care With Confidence.</span>
              </h1>

              <p className="description">
                Explore skin health and skincare with simple,
                educational guidance from DermaSense AI.
              </p>

              <button
                className="main-btn"
                onClick={() => openSection('assistant')}
              >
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
              <div className="card-bottom">
                SKIN KNOWLEDGE • HEALTHY HABITS
              </div>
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
                onClick={() => setShowHistory((value) => !value)}
              >
                Old Chats ▾
              </button>

              <button
                className="new-chat-button"
                onClick={createNewChat}
              >
                + New Chat
              </button>
            </div>

            {showHistory && (
              <div className="chat-history-list">
                {conversations.length === 0 ? (
                  <p>No previous chats yet.</p>
                ) : (
                  conversations.map((conversation) => (
                    <div className="history-item" key={conversation.id}>
                      <button
                        onClick={() => {
                          setActiveId(conversation.id)
                          setShowHistory(false)
                        }}
                      >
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
              {!activeConversation ||
              activeConversation.messages.length === 0 ? (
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
                  {activeConversation.messages.map((message) => (
                    <div
                      className={`message-item ${
                        message.sender === 'ai'
                          ? 'ai-message-item'
                          : 'user-message'
                      }`}
                      key={message.id}
                    >
                      {message.sender === 'ai' && (
                        <div className="ai-label">DermaSense AI</div>
                      )}

                      <div
                        className={
                          message.sender === 'ai'
                            ? 'ai-message'
                            : 'user-message-bubble'
                        }
                      >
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
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  <div ref={messageEndRef} />
                </div>
              )}
            </div>

            {editingId && (
              <div className="editing-note">
                Editing message
                <button
                  onClick={() => {
                    setEditingId(null)
                    setInput('')
                  }}
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="chat-input">
              <input
                ref={inputRef}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') sendMessage()
                }}
                placeholder="Ask a skin-related question..."
                aria-label="Type your message"
              />

              <button onClick={sendMessage}>Send</button>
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
