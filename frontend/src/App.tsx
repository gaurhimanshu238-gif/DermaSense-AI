
import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type Sender = 'user' | 'ai'
type Message = { id: string; text: string; sender: Sender }
type Conversation = { id: string; title: string; messages: Message[] }
type CameraFacingMode = 'user' | 'environment'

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

  // Image and camera states
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [isImageLoading, setIsImageLoading] = useState(false)
  const [showCamera, setShowCamera] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [showAttachmentMenu, setShowAttachmentMenu] = useState(false)

  // Front / back camera selection
  const [cameraFacingMode, setCameraFacingMode] =
    useState<CameraFacingMode>('environment')
  const [isSwitchingCamera, setIsSwitchingCamera] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const messageEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraStreamRef = useRef<MediaStream | null>(null)

  const activeConversation = useMemo(
    () => conversations.find(c => c.id === activeId) ?? null,
    [conversations, activeId]
  )

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations))
  }, [conversations])

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeConversation?.messages, isLoading, isImageLoading])

  // Attach the current camera stream to the video preview.
  useEffect(() => {
    if (showCamera && videoRef.current && cameraStreamRef.current) {
      videoRef.current.srcObject = cameraStreamRef.current
      void videoRef.current.play().catch(() => {
        setCameraError('Unable to start camera preview.')
      })
    }
  }, [showCamera, cameraFacingMode])

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    return () => {
      cameraStreamRef.current?.getTracks().forEach(track => track.stop())
    }
  }, [])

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
    setShowAttachmentMenu(false)
  }

  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach(track => track.stop())
    cameraStreamRef.current = null
    setShowCamera(false)
    setIsSwitchingCamera(false)
  }

  // Start the selected front or back camera.
  const startCamera = async () => {
    setCameraError('')

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Camera is not supported or this page is not using HTTPS.'
      )
      return
    }

    try {
      stopCamera()

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: cameraFacingMode }
        },
        audio: false
      })

      cameraStreamRef.current = stream
      setShowCamera(true)
    } catch {
      setCameraError(
        'Camera permission was denied or the camera is unavailable. Please check browser permissions.'
      )
    }
  }

  // Switch between front and back cameras.
  const flipCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia || isSwitchingCamera) return

    const nextFacingMode: CameraFacingMode =
      cameraFacingMode === 'environment' ? 'user' : 'environment'

    setCameraError('')
    setIsSwitchingCamera(true)

    try {
      // Stop the currently active camera before opening the other one.
      cameraStreamRef.current?.getTracks().forEach(track => track.stop())
      cameraStreamRef.current = null

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacingMode }
        },
        audio: false
      })

      cameraStreamRef.current = stream
      setCameraFacingMode(nextFacingMode)
    } catch {
      setCameraError(
        'Unable to switch camera. The selected camera may not be available or permission may be blocked.'
      )

      // Try to restore the previous camera.
      try {
        const fallbackStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: cameraFacingMode }
          },
          audio: false
        })

        cameraStreamRef.current = fallbackStream
      } catch {
        setShowCamera(false)
      }
    } finally {
      setIsSwitchingCamera(false)
    }
  }

  const validateImage = (file: File) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']

    if (!allowedTypes.includes(file.type)) {
      setCameraError('Please select a JPG, PNG or WEBP image.')
      return false
    }

    if (file.size > 5 * 1024 * 1024) {
      setCameraError('Image size must be 5 MB or less.')
      return false
    }

    setCameraError('')
    setSelectedImage(file)
    setPreviewUrl(URL.createObjectURL(file))
    return true
  }

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]

    if (file) validateImage(file)

    event.target.value = ''
  }

  const capturePhoto = async () => {
    const video = videoRef.current

    if (!video || !video.videoWidth || !video.videoHeight) {
      setCameraError('Camera is not ready. Please try again.')
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight

    const context = canvas.getContext('2d')

    if (!context) {
      setCameraError('Unable to capture the photo.')
      return
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height)

    canvas.toBlob(blob => {
      if (!blob) {
        setCameraError('Unable to create the image.')
        return
      }

      const file = new File([blob], 'camera-photo.jpg', {
        type: 'image/jpeg'
      })

      validateImage(file)
      stopCamera()
    }, 'image/jpeg', 0.9)
  }

  const analyzeImage = async () => {
    if (!selectedImage || isImageLoading || isLoading) return

    const current = activeConversation
    const conversationId = current?.id ?? makeId()
    const previousMessages = current?.messages ?? []

    const userMessage: Message = {
      id: makeId(),
      text: 'I uploaded an image for educational skin analysis.',
      sender: 'user'
    }

    const conversation: Conversation = {
      id: conversationId,
      title:
        !current || !current.title || current.title === 'New chat'
          ? 'Image Analysis'
          : current.title,
      messages: [...previousMessages, userMessage]
    }

    setConversations(previous => {
      const exists = previous.some(c => c.id === conversationId)

      return exists
        ? previous.map(c => c.id === conversationId ? conversation : c)
        : [conversation, ...previous]
    })

    setActiveId(conversationId)
    setShowHistory(false)
    setIsImageLoading(true)
    setCameraError('')

    try {
      const formData = new FormData()
      formData.append('file', selectedImage)

      const response = await fetch(`${API_BASE_URL}/analyze-image`, {
        method: 'POST',
        body: formData
      })

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        throw new Error(
          data?.detail || `Image analysis failed (${response.status})`
        )
      }

      if (!data?.reply) {
        throw new Error('AI returned an empty image analysis.')
      }

      const aiMessage: Message = {
        id: makeId(),
        text: data.reply,
        sender: 'ai'
      }

      setConversations(previous =>
        previous.map(c =>
          c.id === conversationId
            ? { ...c, messages: [...previousMessages, userMessage, aiMessage] }
            : c
        )
      )

      setSelectedImage(null)
      setPreviewUrl('')
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : 'Connection failed'

      const errorMessage: Message = {
        id: makeId(),
        text: `Image analysis error: ${detail}. Please check your connection and backend service.`,
        sender: 'ai'
      }

      setConversations(previous =>
        previous.map(c =>
          c.id === conversationId
            ? { ...c, messages: [...previousMessages, userMessage, errorMessage] }
            : c
        )
      )
    } finally {
      setIsImageLoading(false)
    }
  }

  const sendMessage = async () => {
    const text = input.trim()
    if (!text || isLoading || isImageLoading) return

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
    setShowAttachmentMenu(false)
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
    if (isLoading || isImageLoading) return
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
                            disabled={isLoading || isImageLoading}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {(isLoading || isImageLoading) && (
                    <div className="message-item ai-message-item">
                      <div className="ai-label">DermaSense AI</div>
                      <div className="ai-message">
                        {isImageLoading ? 'Analyzing your image...' : 'Thinking...'}
                      </div>
                    </div>
                  )}

                  <div ref={messageEndRef} />
                </div>
              )}
            </div>

            {/* Camera preview with front/back switch */}
            {showCamera && (
              <div style={{
                marginTop: '12px',
                padding: '12px',
                border: '1px solid #cbded2',
                borderRadius: '12px'
              }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '10px',
                  flexWrap: 'wrap'
                }}>
                  <strong>Camera Preview</strong>

                  <span style={{
                    fontSize: '12px',
                    color: '#26734d',
                    background: '#eaf5ee',
                    padding: '5px 9px',
                    borderRadius: '20px'
                  }}>
                    {cameraFacingMode === 'environment'
                      ? 'Back Camera'
                      : 'Front Camera'}
                  </span>
                </div>

                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{
                    width: '100%',
                    maxHeight: '260px',
                    objectFit: 'cover',
                    borderRadius: '10px',
                    background: '#111'
                  }}
                />

                <div style={{
                  display: 'flex',
                  gap: '8px',
                  marginTop: '10px',
                  flexWrap: 'wrap'
                }}>
                  <button
                    className="new-chat-button"
                    onClick={() => void capturePhoto()}
                    disabled={isSwitchingCamera}
                  >
                    Capture Photo
                  </button>

                  <button
                    className="history-button"
                    onClick={() => void flipCamera()}
                    disabled={isSwitchingCamera}
                    aria-label="Switch between front and back camera"
                  >
                    {isSwitchingCamera
                      ? 'Switching...'
                      : '↻ Flip Camera'}
                  </button>

                  <button className="history-button" onClick={stopCamera}>
                    Close Camera
                  </button>
                </div>
              </div>
            )}

            {/* Selected image preview */}
            {previewUrl && selectedImage && (
              <div style={{
                marginTop: '12px',
                padding: '12px',
                border: '1px solid #cbded2',
                borderRadius: '12px'
              }}>
                <p><strong>Selected Image</strong></p>

                <img
                  src={previewUrl}
                  alt="Selected image preview"
                  style={{
                    width: '100%',
                    maxHeight: '220px',
                    objectFit: 'contain',
                    borderRadius: '10px'
                  }}
                />

                <p style={{ fontSize: '12px' }}>
                  {selectedImage.name} • {(selectedImage.size / 1024 / 1024).toFixed(2)} MB
                </p>

                <div style={{
                  display: 'flex',
                  gap: '8px',
                  flexWrap: 'wrap'
                }}>
                  <button
                    className="new-chat-button"
                    onClick={() => void analyzeImage()}
                    disabled={isImageLoading || isLoading}
                  >
                    {isImageLoading ? 'Analyzing...' : 'Analyze Image'}
                  </button>

                  <button
                    className="history-button"
                    onClick={() => {
                      setSelectedImage(null)
                      setPreviewUrl('')
                    }}
                    disabled={isImageLoading}
                  >
                    Remove Image
                  </button>
                </div>
              </div>
            )}

            {cameraError && (
              <p role="alert" style={{
                color: '#b42318',
                fontSize: '13px',
                marginTop: '8px'
              }}>
                {cameraError}
              </p>
            )}

            {/* Hidden gallery input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImageSelect}
              style={{ display: 'none' }}
            />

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

            {/* Chat input with attachment menu */}
            <div className="chat-input">
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <button
                  type="button"
                  className="history-button"
                  onClick={() => setShowAttachmentMenu(value => !value)}
                  disabled={isLoading || isImageLoading}
                  aria-label="Open attachments"
                  aria-expanded={showAttachmentMenu}
                  style={{
                    fontSize: '22px',
                    minWidth: '42px',
                    height: '42px',
                    padding: '0'
                  }}
                >
                  {showAttachmentMenu ? '×' : '+'}
                </button>

                {showAttachmentMenu && (
                  <div style={{
                    position: 'absolute',
                    bottom: '52px',
                    left: '0',
                    width: '175px',
                    background: '#ffffff',
                    border: '1px solid #d5e5dc',
                    borderRadius: '12px',
                    padding: '8px',
                    boxShadow: '0 5px 20px rgba(0,0,0,0.12)',
                    zIndex: 30
                  }}>
                    <button
                      type="button"
                      className="history-button"
                      style={{
                        width: '100%',
                        marginBottom: '6px',
                        textAlign: 'left'
                      }}
                      onClick={() => {
                        setShowAttachmentMenu(false)
                        fileInputRef.current?.click()
                      }}
                    >
                      ◫ Upload Image
                    </button>

                    <button
                      type="button"
                      className="history-button"
                      style={{
                        width: '100%',
                        textAlign: 'left'
                      }}
                      onClick={() => {
                        setShowAttachmentMenu(false)
                        void startCamera()
                      }}
                      disabled={showCamera}
                    >
                      ◉ Open Camera
                    </button>
                  </div>
                )}
              </div>

              <input
                ref={inputRef}
                value={input}
                onChange={event => setInput(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter') void sendMessage()
                }}
                placeholder="Ask a skin-related question..."
                aria-label="Type your message"
                disabled={isLoading || isImageLoading}
              />

              <button
                onClick={() => void sendMessage()}
                disabled={isLoading || isImageLoading}
              >
                {isLoading ? 'Thinking...' : 'Send'}
              </button>
            </div>

            <p className="chat-disclaimer">
              DermaSense AI provides general educational information,
              not diagnosis or medical treatment. Image analysis is
              not a medical diagnosis.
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
