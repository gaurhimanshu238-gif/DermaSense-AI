
import os
import traceback
import httpx

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(
    title="DermaSense AI",
    description="AI Skin Health Education Assistant",
    version="3.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://gaurhimanshu238-gif.github.io"
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    message: str
    history: list[dict] = Field(default_factory=list)


@app.get("/")
def home():
    return {"message": "DermaSense AI Backend Running!"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.post("/chat")
async def chat(request: ChatRequest):

    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise HTTPException(
            status_code=500,
            detail="Gemini API key is not configured."
        )

    contents = []

    for item in request.history[-10:]:
        role = item.get("role")
        text = item.get("content")

        if not text:
            sender = item.get("sender")
            text = item.get("text")
            role = "model" if sender == "ai" else "user"

        if text and role in ["user", "model"]:
            contents.append({
                "role": role,
                "parts": [{"text": str(text)}]
            })

    contents.append({
        "role": "user",
        "parts": [{"text": request.message}]
    })

    url = (
        "https://generativelanguage.googleapis.com/"
        "v1beta/models/gemini-3.8-flash:generateContent"
    )

    payload = {
        "systemInstruction": {
            "parts": [{
                "text": (
                    "You are DermaSense AI, a helpful skin-health "
                    "education assistant. Answer in the user's language "
                    "such as Hindi, Hinglish or English. Give clear, "
                    "general educational information about skincare. "
                    "Do not diagnose diseases or prescribe medicines. "
                    "For medical concerns, recommend consulting a "
                    "qualified dermatologist."
                )
            }]
        },
        "contents": contents,
        "generationConfig": {
            "maxOutputTokens": 1024
        }
    }

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key
                },
                json=payload
            )

        if response.status_code != 200:
            print(
                "Gemini API error:",
                response.status_code,
                response.text
            )
            raise HTTPException(
                status_code=502,
                detail="Gemini could not generate a response."
            )

        data = response.json()

        reply = (
            data.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text")
        )

        if not reply:
            print("Unexpected Gemini response:", data)
            raise HTTPException(
                status_code=502,
                detail="Gemini returned an empty response."
            )

        return {"reply": reply}

    except HTTPException:
        raise

    except Exception as error:
        print("ERROR TYPE:", type(error).__name__)
        print("ERROR DETAILS:", repr(error))
        traceback.print_exc()

        raise HTTPException(
            status_code=500,
            detail="AI assistant could not generate a response."
        )
