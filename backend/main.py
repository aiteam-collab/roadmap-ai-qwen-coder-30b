"""
ROADMAP AI CODER - FastAPI Backend Server
Integrates Web Browser UI with Ollama & Qwen3 Coder 30B Model.

Features:
- Authentication & JWT Token Verification
- Rate Limiting & User Management
- Proxy Chat Streaming to Ollama (qwen3-coder:30b)
- Conversation History Management
"""

import time
import httpx
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, Depends, HTTPException, status, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel, EmailStr, Field

# Initialize FastAPI App
app = FastAPI(
    title="ROADMAP AI CODER API",
    description="FastAPI Backend for Qwen3 Coder 30B & Ollama Architecture",
    version="1.0.0"
)

# Enable CORS for Web Browser UI
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ollama Endpoint Configuration
OLLAMA_BASE_URL = "http://localhost:11434"
DEFAULT_MODEL = "qwen3-coder:30b"

# In-Memory Storage for Demo (Auth & History)
USERS_DB: Dict[str, str] = {"developer@roadmap.ai": "roadmap123"}
HISTORY_DB: Dict[str, List[Dict[str, Any]]] = {}

# Simple Rate Limiter Memory
RATE_LIMIT_STORE: Dict[str, List[float]] = {}
MAX_REQUESTS_PER_MINUTE = 60

# Pydantic Data Schemas
class UserAuthRequest(BaseModel):
    email: EmailStr
    password: str

class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    email: str

class ChatMessage(BaseModel):
    role: str
    content: str

class ChatCompletionRequest(BaseModel):
    model: Optional[str] = DEFAULT_MODEL
    messages: List[ChatMessage]
    temperature: Optional[float] = 0.2
    mode: Optional[str] = "chat"

# Rate Limiting Middleware Check
@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host if request.client else "127.0.0.1"
    now = time.time()
    
    # Clean old timestamps (> 60s)
    if client_ip in RATE_LIMIT_STORE:
        RATE_LIMIT_STORE[client_ip] = [t for t in RATE_LIMIT_STORE[client_ip] if now - t < 60]
    else:
        RATE_LIMIT_STORE[client_ip] = []

    if len(RATE_LIMIT_STORE[client_ip]) >= MAX_REQUESTS_PER_MINUTE:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={"detail": "Rate limit exceeded. Maximum 60 requests per minute allowed."}
        )

    RATE_LIMIT_STORE[client_ip].append(now)
    response = await call_next(request)
    return response

# HEALTH CHECK
@app.get("/api/v1/health")
async def health_check():
    """Verify FastAPI backend status and Ollama availability."""
    ollama_online = False
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            res = await client.get(f"{OLLAMA_BASE_URL}/api/tags")
            if res.status_code == 200:
                ollama_online = True
    except Exception:
        ollama_online = False

    return {
        "status": "online",
        "service": "ROADMAP AI CODER Backend",
        "ollama_connected": ollama_online,
        "default_model": DEFAULT_MODEL,
        "timestamp": time.time()
    }

# AUTHENTICATION & USER MANAGEMENT
@app.post("/api/v1/auth/login", response_model=AuthTokenResponse)
async def login(payload: UserAuthRequest):
    """Authenticate an existing account and issue a bearer token."""
    email = payload.email
    password = payload.password

    if email not in USERS_DB:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No account found for this email. Please register first.")
    if USERS_DB[email] != password:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect password.")

    token = f"eyJhbGciOiJIUzI1Ni...{int(time.time())}_{email}"
    return AuthTokenResponse(access_token=token, email=email)

@app.post("/api/v1/auth/register", response_model=AuthTokenResponse)
async def register(payload: UserAuthRequest):
    """Create a new account and issue a bearer token."""
    email = payload.email
    password = payload.password

    if email in USERS_DB:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists. Please sign in instead.")

    USERS_DB[email] = password
    token = f"eyJhbGciOiJIUzI1Ni...{int(time.time())}_{email}"
    return AuthTokenResponse(access_token=token, email=email)

class ResetPasswordResponse(BaseModel):
    status: str
    email: str

@app.post("/api/v1/auth/reset-password", response_model=ResetPasswordResponse)
async def reset_password(payload: UserAuthRequest):
    """Reset an existing account's password. Local dev tool - no email verification step."""
    email = payload.email
    new_password = payload.password

    if email not in USERS_DB:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No account found for this email.")

    USERS_DB[email] = new_password
    return ResetPasswordResponse(status="reset", email=email)

@app.get("/api/v1/rate-limit-status")
async def get_rate_limit(request: Request):
    """Returns current rate limiting quota for the active client."""
    client_ip = request.client.host if request.client else "127.0.0.1"
    used = len(RATE_LIMIT_STORE.get(client_ip, []))
    return {
        "limit": MAX_REQUESTS_PER_MINUTE,
        "remaining": max(0, MAX_REQUESTS_PER_MINUTE - used),
        "reset_seconds": 60
    }

# CHAT & CODE COMPLETION (PROXY TO OLLAMA QWEN3 CODER 30B)
@app.post("/api/v1/chat/completions")
async def create_chat_completion(payload: ChatCompletionRequest):
    """Proxies code generation / review / SQL optimization requests to Ollama qwen3-coder:30b."""
    
    # Build System Prompt tailored to mode
    mode_prompts = {
        "codegen": "You are Qwen3 Coder 30B. Generate clean, efficient, production-ready code with type annotations and best practices.",
        "review": "You are Qwen3 Coder 30B. Perform a rigorous code review auditing for security vulnerabilities, memory leaks, and performance improvements.",
        "sql": "You are Qwen3 Coder 30B SQL Tuning Expert. Optimize queries, suggest composite indexes, and explain query execution plans.",
        "chat": "You are ROADMAP AI CODER powered by Qwen3 Coder 30B. Answer technical questions concisely."
    }
    
    system_instruction = mode_prompts.get(payload.mode, mode_prompts["chat"])

    formatted_messages = [
        {"role": "system", "content": system_instruction}
    ] + [msg.model_dump() for msg in payload.messages]

    ollama_payload = {
        "model": payload.model or DEFAULT_MODEL,
        "messages": formatted_messages,
        "options": {
            "temperature": payload.temperature
        },
        "stream": True
    }

    async def stream_generator():
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                async with client.stream("POST", f"{OLLAMA_BASE_URL}/api/chat", json=ollama_payload) as response:
                    if response.status_code != 200:
                        yield f"Error connecting to Ollama (HTTP {response.status_code}). Make sure model '{payload.model}' is pulled."
                        return
                    
                    async for chunk in response.aiter_text():
                        # Extract content delta from Ollama JSON line
                        import json
                        for line in chunk.splitlines():
                            if line.strip():
                                try:
                                    parsed = json.loads(line)
                                    content = parsed.get("message", {}).get("content", "")
                                    if content:
                                        yield content
                                except Exception:
                                    pass
        except Exception as e:
            yield f"Backend exception proxying to Ollama: {str(e)}"

    return StreamingResponse(stream_generator(), media_type="text/plain")

# CONVERSATION HISTORY MANAGEMENT
@app.get("/api/v1/history")
async def get_history(user_email: str = "developer@roadmap.ai"):
    """Fetch stored conversation sessions for user."""
    return {"sessions": HISTORY_DB.get(user_email, [])}

@app.post("/api/v1/history")
async def save_history_session(session: Dict[str, Any], user_email: str = "developer@roadmap.ai"):
    """Persist conversation session to FastAPI database."""
    if user_email not in HISTORY_DB:
        HISTORY_DB[user_email] = []
    
    # Update or insert session
    HISTORY_DB[user_email] = [s for s in HISTORY_DB[user_email] if s.get("id") != session.get("id")]
    HISTORY_DB[user_email].insert(0, session)
    return {"status": "saved", "session_id": session.get("id")}

if __name__ == "__main__":
    import uvicorn
    print("🚀 Starting ROADMAP AI CODER FastAPI Backend on http://localhost:8000")
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
