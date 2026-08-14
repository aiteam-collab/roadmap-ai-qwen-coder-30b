# 🚀 ROADMAP AI CODER

A ChatGPT-style Frontend Web Studio & FastAPI Backend designed specifically for **Ollama** running the **Qwen3 Coder 30B** LLM.

```
                    ROADMAP AI CODER
                         │
              ┌──────────▼──────────┐
              │     Web Browser     │
              │                     │
              │  Login              │
              │  Chat with Qwen     │
              │  Code Generation    │
              │  Code Review        │
              │  SQL Optimization   │
              └──────────┬──────────┘
                         │
                         │ HTTPS / REST
                         ▼
              ┌──────────────────────┐
              │     FastAPI Backend  │
              │                      │
              │ Authentication       │
              │ Authorization        │
              │ User Management      │
              │ Rate Limiting        │
              │ Conversation History │
              └──────────┬───────────┘
                         │
                         │ localhost:11434
                         ▼
              ┌──────────────────────┐
              │        Ollama        │
              │                      │
              │ qwen3-coder:30b      │
              └──────────────────────┘
```

---

## ✨ Features

- **ChatGPT-Style Developer Interface**: Sleek Dark-Slate theme, responsive sidebar, streaming responses, and syntax-highlighted code blocks.
- **4 Dedicated Workflow Modes**:
  1. 💬 **Chat with Qwen**: General programming Q&A, system architecture advice, algorithm walkthroughs.
  2. ⚡ **Code Generation**: Automated generation of REST APIs, Pydantic schemas, async microservices, and UI components.
  3. 🔍 **Code Review & Audit**: Security vulnerability scanner (SQLi, XSS), memory leak detector, and code refactoring diff view.
  4. 🗄️ **SQL Optimization**: PostgreSQL/MySQL query tuning, indexing strategy recommendations, and EXPLAIN execution plan analysis.
- **Multi-Backend Architecture**:
  - **FastAPI Mode (`http://localhost:8000`)**: Full auth, rate limiting middleware, history endpoints, and streaming proxy.
  - **Direct Ollama Mode (`http://localhost:11434`)**: Direct client-to-Ollama browser fallback.
  - **Interactive Demo Mode**: Zero-dependency offline simulation.
- **Code Studio Tools**: One-click code copying, raw file download, and side-by-side refactoring diff modal.

---

## 🛠️ Quick Start Guide

### 1. Run Frontend Web App

Make sure Node.js is installed. In the root directory:

```bash
# Install dependencies
npm install

# Start Vite Dev Server (Port 3000)
npm run dev
```

Open `http://localhost:3000` in your web browser.

---

### 2. Start FastAPI Backend (Optional / Recommended)

To run the complete architecture with Authentication, Rate Limiting, and History:

```bash
# Navigate to backend directory
cd backend

# Create virtual environment (optional)
python3 -m venv venv
source venv/bin/activate

# Install requirements
pip install -r requirements.txt

# Start FastAPI server
python3 main.py
```

The FastAPI backend will start at `http://localhost:8000`.

---

### 3. Ensure Ollama & Qwen3 Coder 30B are Running

Ensure Ollama is installed on your system and pull the Qwen3 Coder model:

```bash
# Pull and start Qwen3 Coder 30B model
ollama run qwen3-coder:30b
```

---

## ⚙️ Architecture & API Endpoints

FastAPI backend exposes the following REST API endpoints:

- `GET /api/v1/health` - Server & Ollama connectivity health status
- `POST /api/v1/auth/login` - User authentication & JWT bearer issuance
- `GET /api/v1/rate-limit-status` - Active rate limit status (default: 60 req/min)
- `POST /api/v1/chat/completions` - Streaming proxy to Ollama `qwen3-coder:30b`
- `GET /api/v1/history` & `POST /api/v1/history` - Session history persistence

---

## 📜 License

MIT License - ROADMAP AI CODER Architecture.
