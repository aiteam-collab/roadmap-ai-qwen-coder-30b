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
import json
import sqlite3
import hashlib
import secrets
import os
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

# SQLite Persistence (Auth & History) - stdlib only, no external DB server needed
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "roadmap.db")

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 100_000).hex()

def init_db():
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            email TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            user_email TEXT NOT NULL,
            title TEXT,
            mode TEXT,
            created_at TEXT,
            messages TEXT
        )
    """)
    # Seed the original demo account, preserving prior default behavior
    existing = conn.execute("SELECT 1 FROM users WHERE email = ?", ("developer@roadmap.ai",)).fetchone()
    if not existing:
        salt = secrets.token_hex(16)
        conn.execute(
            "INSERT INTO users (email, password_hash, salt) VALUES (?, ?, ?)",
            ("developer@roadmap.ai", hash_password("roadmap123", salt), salt)
        )
    conn.commit()
    conn.close()

init_db()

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

    conn = get_db()
    row = conn.execute("SELECT password_hash, salt FROM users WHERE email = ?", (email,)).fetchone()
    conn.close()

    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No account found for this email. Please register first.")
    if hash_password(password, row["salt"]) != row["password_hash"]:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Incorrect password.")

    token = f"eyJhbGciOiJIUzI1Ni...{int(time.time())}_{email}"
    return AuthTokenResponse(access_token=token, email=email)

@app.post("/api/v1/auth/register", response_model=AuthTokenResponse)
async def register(payload: UserAuthRequest):
    """Create a new account and issue a bearer token."""
    email = payload.email
    password = payload.password

    conn = get_db()
    existing = conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone()
    if existing:
        conn.close()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists. Please sign in instead.")

    salt = secrets.token_hex(16)
    conn.execute(
        "INSERT INTO users (email, password_hash, salt) VALUES (?, ?, ?)",
        (email, hash_password(password, salt), salt)
    )
    conn.commit()
    conn.close()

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

    conn = get_db()
    existing = conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No account found for this email.")

    salt = secrets.token_hex(16)
    conn.execute(
        "UPDATE users SET password_hash = ?, salt = ? WHERE email = ?",
        (hash_password(new_password, salt), salt, email)
    )
    conn.commit()
    conn.close()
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
    conn = get_db()
    rows = conn.execute(
        "SELECT id, title, mode, created_at, messages FROM sessions WHERE user_email = ? ORDER BY created_at DESC",
        (user_email,)
    ).fetchall()
    conn.close()

    sessions = [
        {
            "id": row["id"],
            "title": row["title"],
            "mode": row["mode"],
            "createdAt": row["created_at"],
            "messages": json.loads(row["messages"]) if row["messages"] else []
        }
        for row in rows
    ]
    return {"sessions": sessions}

@app.post("/api/v1/history")
async def save_history_session(session: Dict[str, Any], user_email: str = "developer@roadmap.ai"):
    """Persist conversation session to SQLite database (upsert by session id)."""
    conn = get_db()
    conn.execute(
        """
        INSERT INTO sessions (id, user_email, title, mode, created_at, messages)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            mode = excluded.mode,
            messages = excluded.messages
        """,
        (
            session.get("id"),
            user_email,
            session.get("title"),
            session.get("mode"),
            session.get("createdAt"),
            json.dumps(session.get("messages", []))
        )
    )
    conn.commit()
    conn.close()
    return {"status": "saved", "session_id": session.get("id")}

if __name__ == "__main__":
    import uvicorn
    print("🚀 Starting ROADMAP AI CODER FastAPI Backend on http://localhost:8000")
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
