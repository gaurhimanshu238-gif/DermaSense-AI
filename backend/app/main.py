from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="DermaSense AI",
    description="AI Skin Health Education Assistant",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def home():
    return {
        "message": "Welcome to DermaSense AI!",
        "status": "Running"
    }

@app.get("/health")
def health():
    return {
        "status": "healthy",
        "project": "DermaSense AI"
    }