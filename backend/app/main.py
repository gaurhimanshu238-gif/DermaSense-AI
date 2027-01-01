
import os
import asyncio
import traceback
import httpx

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Load environment variables from backend/.env
load_dotenv()

app = FastAPI(
    title="DermaSense AI",
    description="AI Skin Health Education Assistant",
    version="4.1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "https://gaurhimanshu238-gif.github.io"
    ],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ChatRequest(BaseModel):
    message: str
    history: list[dict] = Field(default_factory=list)


usage = {
    "total_requests": 0,
    "successful_requests": 0,
    "failed_requests": 0,
    "gemini_requests": 0,
    "ollama_requests": 0,
    "total_tokens": 0
}

usage_lock = asyncio.Lock()

SYSTEM_PROMPT = """
You are DermaSense AI, a helpful skin-health education assistant.

Answer in the user's language, such as Hindi, Hinglish or English.

Give clear, general educational information about skincare,
ingredients, routines, hydration and sun protection.

Do not diagnose diseases or prescribe medicines.
For medical concerns, recommend consulting a qualified
dermatologist.

Never claim that you can replace a medical professional.
"""


@app.get("/")
def home():
    return {"message": "DermaSense AI Backend Running!"}


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/usage")
async def get_usage():
    async with usage_lock:
        return {
            "usage": usage,
            "note": "Counters are in-memory and reset after server restart. Token usage is not a billing statement."
        }


async def record_usage(provider, tokens=0, success=True):
    async with usage_lock:
        usage["total_requests"] += 1

        if success:
            usage["successful_requests"] += 1
        else:
            usage["failed_requests"] += 1

        if provider == "gemini":
            usage["gemini_requests"] += 1

        if provider == "ollama":
            usage["ollama_requests"] += 1

        usage["total_tokens"] += tokens


def prepare_history(history):
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]

    for item in history[-10:]:
        role = item.get("role")
        content = item.get("content")

        if not content:
            content = item.get("text")
            sender = item.get("sender")
            role = "assistant" if sender == "ai" else "user"

        if role == "model":
            role = "assistant"

        if content and role in ["user", "assistant"]:
            messages.append({
                "role": role,
                "content": str(content)
            })

    return messages


async def ask_gemini(client, request):
    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise RuntimeError("Gemini API key is not configured.")

    contents = []

    for item in request.history[-10:]:
        role = item.get("role")
        message_text = item.get("content")

        if not message_text:
            message_text = item.get("text")
            role = "model" if item.get("sender") == "ai" else "user"

        if role == "assistant":
            role = "model"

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
            "parts": [{"text": SYSTEM_PROMPT}]
        },
        "contents": contents,
        "generationConfig": {
            "temperature": 0.7,
            "maxOutputTokens": 1024
        }
    }

    retryable = [429, 500, 502, 503, 504]

    for attempt in range(3):
        response = await client.post(
            url,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key
            },
            json=payload
        )

        if response.status_code == 200:
            data = response.json()
            candidates = data.get("candidates", [])

            if not candidates:
                raise RuntimeError("Gemini returned no response.")

            parts = candidates[0].get("content", {}).get("parts", [])
            reply = "\n".join(
                p.get("text", "") for p in parts if p.get("text")
            )

            if not reply:
                raise RuntimeError("Gemini returned an empty response.")

            tokens = data.get("usageMetadata", {}).get(
                "totalTokenCount", 0
            )

            return reply, tokens

        if response.status_code not in retryable:
            raise RuntimeError(
                f"Gemini returned HTTP {response.status_code}"
            )

        if attempt < 2:
            await asyncio.sleep(2 ** (attempt + 1))

    raise RuntimeError("Gemini is temporarily unavailable.")


async def ask_ollama(client, request):
    ollama_url = os.getenv("OLLAMA_BASE_URL")
    ollama_model = os.getenv("OLLAMA_MODEL")

    if not ollama_url or not ollama_model:
        raise RuntimeError("Ollama backup is not configured.")

    url = ollama_url.rstrip("/") + "/api/chat"

    payload = {
        "model": ollama_model,
        "messages": prepare_history(request.history) + [{
            "role": "user",
            "content": request.message
        }],
        "stream": False,
        "options": {
            "temperature": 0.7,
            "num_predict": 1024
        }
    }

    response = await client.post(url, json=payload)
    response.raise_for_status()

    data = response.json()
    reply = data.get("message", {}).get("content", "")

    if not reply:
        raise RuntimeError("Ollama returned an empty response.")

    tokens = (
        data.get("prompt_eval_count", 0)
        + data.get("eval_count", 0)
    )

    return reply, tokens


@app.post("/chat")
async def chat(request: ChatRequest):

    if not request.message.strip():
        raise HTTPException(
            status_code=400,
            detail="Please enter a message."
        )

    provider = "none"

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:

            try:
                print("Trying primary AI: Gemini")

                reply, tokens = await ask_gemini(client, request)
                provider = "gemini"

            except Exception as gemini_error:
                print("Gemini unavailable:", str(gemini_error))
                print("Trying configured Ollama backup.")

                try:
                    reply, tokens = await ask_ollama(client, request)
                    provider = "ollama"

                except Exception as ollama_error:
                    print("Ollama unavailable:", str(ollama_error))

                    raise HTTPException(
                        status_code=503,
                        detail=(
                            "Our AI assistant is temporarily unavailable. "
                            "Please try again later."
                        )
                    )

        await record_usage(provider, tokens, True)

        return {
            "reply": reply,
            "provider": provider
        }

    except HTTPException:
        await record_usage(provider, 0, False)
        raise

    except Exception as error:
        print("ERROR:", repr(error))
        traceback.print_exc()

        await record_usage(provider, 0, False)

        raise HTTPException(
            status_code=503,
            detail=(
                "Our AI assistant is temporarily unavailable. "
                "Please try again later."
            )
        )
