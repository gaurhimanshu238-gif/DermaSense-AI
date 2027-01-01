
import os
import asyncio
import base64
import traceback
import httpx

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field


# ---------------- ENVIRONMENT ----------------

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_FILE = os.path.join(BASE_DIR, ".env")

load_dotenv(ENV_FILE)

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

GEMINI_URL = (
    f"https://generativelanguage.googleapis.com/"
    f"v1beta/models/{GEMINI_MODEL}:generateContent"
)

MAX_IMAGE_SIZE = 5 * 1024 * 1024

ALLOWED_IMAGE_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp"
}


# ---------------- FASTAPI ----------------

app = FastAPI(
    title="DermaSense AI",
    description="AI Skin Health Education Assistant",
    version="5.1.0"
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


# ---------------- REQUEST MODEL ----------------

class ChatRequest(BaseModel):
    message: str
    history: list[dict] = Field(default_factory=list)


# ---------------- USAGE ----------------

usage = {
    "total_requests": 0,
    "successful_requests": 0,
    "failed_requests": 0,
    "gemini_requests": 0,
    "ollama_requests": 0,
    "total_tokens": 0
}

usage_lock = asyncio.Lock()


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


# ---------------- PROMPTS ----------------

SYSTEM_PROMPT = """
You are DermaSense AI, a helpful skin-health education assistant.

Answer in the user's language, including Hindi, Hinglish or English.

Give clear educational information about:
- Skincare routines
- Skin types
- Common skincare ingredients
- Hydration
- Sunscreen
- General skin care habits

Do not diagnose diseases.
Do not prescribe medicines or medical treatments.
Do not claim to replace a dermatologist.

For persistent, painful, worsening or concerning skin problems,
recommend consulting a qualified dermatologist.

Be friendly, clear and responsible.
"""

IMAGE_PROMPT = """
You are DermaSense AI, an educational skin-health assistant.

Analyze the uploaded image only for general skincare education.

IMPORTANT RULES:

1. Do not diagnose any disease or medical condition.
2. Do not prescribe medicines or treatments.
3. Do not identify the person in the image.
4. Do not infer identity, age, gender or ethnicity.
5. Describe only visible, non-diagnostic observations.
6. Explain that lighting, camera quality and image angle
   can affect observations.
7. Give gentle, general skincare education.
8. Recommend a qualified dermatologist for persistent,
   painful, worsening or concerning skin problems.
9. Never claim that image analysis is a medical diagnosis.
10. Answer in simple English, Hindi or Hinglish based on
    the user's language.

Use this structure:

1. General visible observations
2. Relevant skincare education
3. Gentle skincare suggestions
4. When professional advice may be useful

Be respectful, cautious and clear.
"""


# ---------------- GEMINI HELPERS ----------------

def get_gemini_headers():

    api_key = os.getenv("GEMINI_API_KEY")

    if not api_key:
        raise RuntimeError(
            "GEMINI_API_KEY is missing from backend/.env "
            "or Render environment variables."
        )

    return {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key
    }


def extract_reply(data):

    candidates = data.get("candidates", [])

    if not candidates:
        raise RuntimeError(
            f"Gemini returned no candidates: {data}"
        )

    parts = candidates[0].get("content", {}).get("parts", [])

    reply = "\n".join(
        part.get("text", "")
        for part in parts
        if part.get("text")
    )

    if not reply:
        raise RuntimeError(
            "Gemini returned an empty response."
        )

    tokens = data.get("usageMetadata", {}).get(
        "totalTokenCount", 0
    )

    return reply, tokens


async def gemini_post(client, payload):

    retryable = [408, 429, 500, 502, 503, 504]

    for attempt in range(3):

        response = await client.post(
            GEMINI_URL,
            headers=get_gemini_headers(),
            json=payload
        )

        if response.status_code == 200:
            return response.json()

        # Keep Google's actual error details in terminal.
        error_details = response.text[:1500]

        print(
            f"Gemini API ERROR | "
            f"HTTP {response.status_code} | "
            f"{error_details}"
        )

        if response.status_code not in retryable:
            raise RuntimeError(
                f"Gemini HTTP {response.status_code}: "
                f"{error_details}"
            )

        if attempt < 2:
            await asyncio.sleep(2 ** (attempt + 1))

    raise RuntimeError(
        "Gemini service is unavailable after retries."
    )


# ---------------- CHAT HISTORY ----------------

def prepare_history(history):

    messages = [
        {
            "role": "system",
            "content": SYSTEM_PROMPT
        }
    ]

    for item in history[-10:]:

        role = item.get("role")
        content = item.get("content")

        if not content:
            content = item.get("text")
            sender = item.get("sender")

            role = (
                "assistant"
                if sender == "ai"
                else "user"
            )

        if role == "model":
            role = "assistant"

        if content and role in ["user", "assistant"]:

            messages.append({
                "role": role,
                "content": str(content)
            })

    return messages


# ---------------- GEMINI CHAT ----------------

async def ask_gemini(client, request):

    contents = []

    for item in request.history[-10:]:

        role = item.get("role")
        message_text = item.get("content")

        if not message_text:
            message_text = item.get("text")

            role = (
                "model"
                if item.get("sender") == "ai"
                else "user"
            )

        if role == "assistant":
            role = "model"

        if message_text and role in ["user", "model"]:

            contents.append({
                "role": role,
                "parts": [
                    {"text": str(message_text)}
                ]
            })

    contents.append({
        "role": "user",
        "parts": [
            {"text": request.message}
        ]
    })

    payload = {
        "systemInstruction": {
            "parts": [
                {"text": SYSTEM_PROMPT}
            ]
        },
        "contents": contents,
        "generationConfig": {
            "temperature": 0.7,
            "maxOutputTokens": 1024
        }
    }

    data = await gemini_post(client, payload)

    return extract_reply(data)


# ---------------- OLLAMA TEXT BACKUP ----------------

async def ask_ollama(client, request):

    ollama_url = os.getenv("OLLAMA_BASE_URL")
    ollama_model = os.getenv("OLLAMA_MODEL")

    if not ollama_url or not ollama_model:
        raise RuntimeError(
            "Ollama backup is not configured."
        )

    url = ollama_url.rstrip("/") + "/api/chat"

    payload = {
        "model": ollama_model,
        "messages": prepare_history(request.history) + [
            {
                "role": "user",
                "content": request.message
            }
        ],
        "stream": False,
        "options": {
            "temperature": 0.7,
            "num_predict": 1024
        }
    }

    response = await client.post(
        url,
        json=payload
    )

    response.raise_for_status()

    data = response.json()

    reply = data.get("message", {}).get("content", "")

    if not reply:
        raise RuntimeError(
            "Ollama returned an empty response."
        )

    tokens = (
        data.get("prompt_eval_count", 0)
        + data.get("eval_count", 0)
    )

    return reply, tokens


# ---------------- GEMINI IMAGE ANALYSIS ----------------

async def ask_gemini_image(client, image_bytes, mime_type):

    image_base64 = base64.b64encode(
        image_bytes
    ).decode("utf-8")

    payload = {
        "systemInstruction": {
            "parts": [
                {"text": IMAGE_PROMPT}
            ]
        },
        "contents": [
            {
                "role": "user",
                "parts": [
                    {
                        "text": (
                            "Please provide general, "
                            "non-diagnostic skincare education "
                            "based on this image."
                        )
                    },
                    {
                        "inlineData": {
                            "mimeType": mime_type,
                            "data": image_base64
                        }
                    }
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.4,
            "maxOutputTokens": 1200
        }
    }

    data = await gemini_post(client, payload)

    return extract_reply(data)


# ---------------- BASIC ROUTES ----------------

@app.get("/")
def home():

    return {
        "message": "DermaSense AI Backend Running!",
        "version": "5.1.0"
    }


@app.get("/health")
def health():

    return {
        "status": "healthy",
        "service": "DermaSense AI",
        "version": "5.1.0"
    }


@app.get("/usage")
async def get_usage():

    async with usage_lock:

        return {
            "usage": usage,
            "note": (
                "Counters are in-memory and reset after "
                "server restart. Token usage is not a "
                "billing statement."
            )
        }


# ---------------- CHAT ENDPOINT ----------------

@app.post("/chat")
async def chat(request: ChatRequest):

    if not request.message.strip():

        raise HTTPException(
            status_code=400,
            detail="Please enter a message."
        )

    provider = "none"

    try:

        async with httpx.AsyncClient(timeout=120.0) as client:

            try:

                print("Trying primary AI: Gemini")

                reply, tokens = await ask_gemini(
                    client,
                    request
                )

                provider = "gemini"

            except Exception as gemini_error:

                print(
                    "Gemini unavailable:",
                    str(gemini_error)
                )

                print("Trying configured Ollama backup.")

                try:

                    reply, tokens = await ask_ollama(
                        client,
                        request
                    )

                    provider = "ollama"

                except Exception as ollama_error:

                    print(
                        "Ollama unavailable:",
                        str(ollama_error)
                    )

                    raise HTTPException(
                        status_code=503,
                        detail=(
                            "Our AI assistant is temporarily "
                            "unavailable. Please try again later."
                        )
                    )

        await record_usage(
            provider,
            tokens,
            True
        )

        return {
            "reply": reply,
            "provider": provider
        }

    except HTTPException:

        await record_usage(
            provider,
            0,
            False
        )

        raise

    except Exception as error:

        print("CHAT ERROR:", repr(error))
        traceback.print_exc()

        await record_usage(
            provider,
            0,
            False
        )

        raise HTTPException(
            status_code=503,
            detail=(
                "Our AI assistant is temporarily "
                "unavailable. Please try again later."
            )
        )


# ---------------- IMAGE ANALYSIS ENDPOINT ----------------

@app.post("/analyze-image")
async def analyze_image(file: UploadFile = File(...)):

    image_bytes = b""
    provider = "gemini"

    try:

        if file.content_type not in ALLOWED_IMAGE_TYPES:

            raise HTTPException(
                status_code=400,
                detail="Please upload a JPG, PNG or WEBP image."
            )

        image_bytes = await file.read(
            MAX_IMAGE_SIZE + 1
        )

        if not image_bytes:

            raise HTTPException(
                status_code=400,
                detail="The uploaded image is empty."
            )

        if len(image_bytes) > MAX_IMAGE_SIZE:

            raise HTTPException(
                status_code=413,
                detail="Image size must be 5 MB or less."
            )

        print(
            "Starting Gemini image analysis:",
            file.content_type,
            len(image_bytes),
            "bytes"
        )

        async with httpx.AsyncClient(timeout=120.0) as client:

            reply, tokens = await ask_gemini_image(
                client,
                image_bytes,
                file.content_type
            )

        await record_usage(
            provider,
            tokens,
            True
        )

        return {
            "reply": reply,
            "provider": "gemini",
            "image_saved": False
        }

    except HTTPException:

        await record_usage(
            provider,
            0,
            False
        )

        raise

    except Exception as error:

        print(
            "IMAGE ANALYSIS ERROR:",
            repr(error)
        )

        traceback.print_exc()

        await record_usage(
            provider,
            0,
            False
        )

        raise HTTPException(
            status_code=503,
            detail=(
                "Image analysis is temporarily unavailable. "
                "Please try again later."
            )
        )

    finally:

        # Do not persist the uploaded image on this backend.
        image_bytes = b""
        await file.close()
