
import os
import asyncio
import traceback
import httpx

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(
    title="DermaSense AI",
    description="AI Skin Health Education Assistant",
    version="3.2.0"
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
        message_text = item.get("content")

        if not message_text:
            sender = item.get("sender")
            message_text = item.get("text")
            role = "model" if sender == "ai" else "user"

        if message_text and role in ["user", "model"]:
            contents.append({
                "role": role,
                "parts": [{"text": str(message_text)}]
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
            "temperature": 0.7,
            "maxOutputTokens": 1024
        }
    }

    retryable_statuses = [429, 500, 502, 503, 504]

    try:
        async with httpx.AsyncClient(timeout=120.0) as client:

            response = None

            for attempt in range(4):

                print(
                    f"Gemini request attempt {attempt + 1}/4"
                )

                response = await client.post(
                    url,
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": api_key
                    },
                    json=payload
                )

                if response.status_code == 200:
                    print("Gemini response successful.")
                    break

                print(
                    f"Gemini error: HTTP {response.status_code}"
                )
                print("Gemini error details:", response.text[:2000])

                if (
                    response.status_code in retryable_statuses
                    and attempt < 3
                ):
                    wait_time = 2 ** (attempt + 1)

                    print(
                        f"Temporary Gemini error. "
                        f"Retrying after {wait_time} seconds."
                    )

                    await asyncio.sleep(wait_time)
                    continue

                if response.status_code in retryable_statuses:
                    raise HTTPException(
                        status_code=503,
                        detail=(
                            "Gemini is temporarily busy. "
                            "Please try again shortly."
                        )
                    )

                raise HTTPException(
                    status_code=502,
                    detail="Gemini could not generate a response."
                )

            if response is None or response.status_code != 200:
                raise HTTPException(
                    status_code=503,
                    detail="Gemini is temporarily unavailable."
                )

        data = response.json()

        candidates = data.get("candidates", [])

        if not candidates:
            print("Gemini returned no candidates:", data)
            raise HTTPException(
                status_code=502,
                detail="Gemini returned an empty response."
            )

        parts = candidates[0].get("content", {}).get("parts", [])

        reply = "\n".join(
            part.get("text", "")
            for part in parts
            if part.get("text")
        )

        if not reply:
            raise HTTPException(
                status_code=502,
                detail="Gemini returned an empty response."
            )

        return {"reply": reply}

    except HTTPException:
        raise

    except httpx.TimeoutException:
        print("Gemini request timed out.")
        raise HTTPException(
            status_code=504,
            detail="Gemini response timed out. Please try again."
        )

    except Exception as error:
        print("ERROR TYPE:", type(error).__name__)
        print("ERROR DETAILS:", repr(error))
        traceback.print_exc()

        raise HTTPException(
            status_code=500,
            detail="AI assistant could not generate a response."
        )
