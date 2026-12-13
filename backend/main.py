
from __future__ import annotations

import logging
import os
import re
import sqlite3
import uuid

from collections import defaultdict, deque
from contextlib import contextmanager
from datetime import date, datetime, timezone
from pathlib import Path
from time import monotonic
from typing import Any, Iterator, Optional

from fastapi import (
    Depends,
    FastAPI,
    File,
    Header,
    HTTPException,
    Request,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parent.parent

try:
    from dotenv import load_dotenv
    load_dotenv(ROOT_DIR / ".env")
except ImportError:
    pass

from .rag import RAGService
from .agent import run_benz_agent


# =====================================================
# CONFIGURATION
# =====================================================

logger = logging.getLogger("power_house.benz")

GOOGLE_API_KEY = (
    os.getenv("GOOGLE_API_KEY", "").strip()
    or os.getenv("GEMINI_API_KEY", "").strip()
)

BENZ_MODEL = os.getenv(
    "BENZ_MODEL",
    "gemini-3.5-flash-lite"
).strip()

DATA_DIR = ROOT_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_DB = DATA_DIR / "power_house.db"

RAG_PDF_PATH = (
    ROOT_DIR / "knowledge" / "POWER_HOUSE_GYM_KNOWLEDGE.pdf"
)

RAG_UPLOAD_DIR = DATA_DIR / "uploads"
RAG_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

RAG_CHROMA_PATH = Path(
    os.getenv(
        "CHROMA_DB_PATH",
        str(DATA_DIR / "chroma")
    )
).expanduser()

DB_PATH = Path(
    os.getenv(
        "DATABASE_PATH",
        str(DEFAULT_DB)
    )
).expanduser()

DB_PATH.parent.mkdir(parents=True, exist_ok=True)

rag_service = RAGService(RAG_CHROMA_PATH)

RAG_BOOTSTRAP_ERROR: Optional[str] = None

_BENZ_REQUESTS: dict[str, deque[float]] = defaultdict(deque)

BENZ_RATE_LIMIT_PER_MINUTE = max(
    1,
    int(os.getenv("BENZ_RATE_LIMIT_PER_MINUTE", "20"))
)


# =====================================================
# FASTAPI APPLICATION
# =====================================================

app = FastAPI(
    title="POWER HOUSE Gym API",
    description=(
        "Backend APIs for POWER HOUSE memberships, bookings, "
        "BENZ Agentic AI and Gemini PDF RAG."
    ),
    version="2.0.0",
)

allowed_origins = [
    item.strip()
    for item in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5500,"
        "http://127.0.0.1:5500,"
        "http://localhost:5173,"
        "http://127.0.0.1:5173",
    ).split(",")
    if item.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Admin-Key"],
)


# =====================================================
# COMMON HELPERS
# =====================================================

def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:

    connection = sqlite3.connect(
        DB_PATH,
        timeout=20
    )

    connection.row_factory = sqlite3.Row

    connection.execute("PRAGMA foreign_keys = ON")

    try:
        yield connection
        connection.commit()

    except Exception:
        connection.rollback()
        raise

    finally:
        connection.close()


# =====================================================
# DATABASE INITIALIZATION
# =====================================================

def init_database() -> None:

    with get_connection() as conn:

        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                plan TEXT NOT NULL,
                goal TEXT DEFAULT '',
                status TEXT NOT NULL DEFAULT 'enquiry',
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_members_email
            ON members(email);

            CREATE TABLE IF NOT EXISTS trainer_bookings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT NOT NULL,
                coach TEXT NOT NULL,
                booking_date TEXT NOT NULL,
                time_slot TEXT NOT NULL,
                email TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'requested',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS trial_bookings (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                visit_date TEXT NOT NULL,
                program TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'requested',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS contact_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                subject TEXT NOT NULL,
                message TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'new',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS newsletter_subscribers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            );
            """
        )


# =====================================================
# STARTUP
# =====================================================

@app.on_event("startup")
async def on_startup() -> None:

    global RAG_BOOTSTRAP_ERROR

    init_database()

    if not GOOGLE_API_KEY:
        logger.warning(
            "GOOGLE_API_KEY is missing. "
            "BENZ AI and Gemini RAG are unavailable."
        )
        return

    try:

        result = await rag_service.ensure_sample_indexed(
            RAG_PDF_PATH
        )

        if result:
            logger.info(
                "Gemini RAG startup indexing result: %s",
                result
            )

        RAG_BOOTSTRAP_ERROR = None

    except Exception as exc:

        RAG_BOOTSTRAP_ERROR = str(exc)[:300]

        logger.exception(
            "Gemini RAG startup indexing failed"
        )


# =====================================================
# REQUEST MODELS
# =====================================================

class MemberCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=254)
    phone: str = Field(min_length=7, max_length=25)
    plan: str = Field(min_length=2, max_length=80)
    goal: str = Field(default="", max_length=250)


class MemberUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    email: Optional[str] = Field(default=None, min_length=5, max_length=254)
    phone: Optional[str] = Field(default=None, min_length=7, max_length=25)
    plan: Optional[str] = Field(default=None, min_length=2, max_length=80)
    goal: Optional[str] = Field(default=None, max_length=250)
    status: Optional[str] = Field(default=None, max_length=30)


class TrainerBookingCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    phone: str = Field(min_length=7, max_length=25)
    coach: str = Field(min_length=2, max_length=120)
    booking_date: date
    time_slot: str = Field(min_length=3, max_length=40)
    email: str = Field(min_length=5, max_length=254)


class TrialBookingCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=254)
    phone: str = Field(min_length=7, max_length=25)
    visit_date: date
    program: str = Field(
        default="Full Gym Floor Access",
        max_length=120
    )


class ContactCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=254)
    subject: str = Field(min_length=3, max_length=150)
    message: str = Field(min_length=10, max_length=3000)


class NewsletterCreate(BaseModel):
    email: str = Field(min_length=5, max_length=254)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=400)
    history: list[dict[str, Any]] = Field(
        default_factory=list,
        max_length=12
    )


class RAGSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=600)
    top_k: int = Field(default=4, ge=1, le=8)


# =====================================================
# VALIDATION HELPERS
# =====================================================

def clean_email(value: str) -> str:

    email = value.strip().lower()

    if not re.fullmatch(
        r"[^\s@]+@[^\s@]+\.[^\s@]{2,}",
        email
    ):
        raise HTTPException(
            status_code=422,
            detail="Please enter a valid email address."
        )

    return email


def clean_phone(value: str) -> str:

    digits = re.sub(r"\D", "", value)

    if not 7 <= len(digits) <= 15:
        raise HTTPException(
            status_code=422,
            detail="Please enter a valid phone number."
        )

    return value.strip()


def require_admin(
    x_admin_key: Optional[str] = Header(default=None)
) -> None:

    expected = os.getenv("ADMIN_API_KEY", "").strip()

    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Admin API is disabled. "
                "Set ADMIN_API_KEY in the environment first."
            )
        )

    if not x_admin_key or x_admin_key != expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Admin-Key."
        )


# =====================================================
# DATABASE HELPERS
# =====================================================

def insert_row(
    table: str,
    values: dict[str, Any]
) -> dict[str, Any]:

    columns = list(values.keys())

    placeholders = ", ".join("?" for _ in columns)

    sql = (
        f"INSERT INTO {table} "
        f"({', '.join(columns)}) "
        f"VALUES ({placeholders})"
    )

    with get_connection() as conn:

        cursor = conn.execute(
            sql,
            [values[column] for column in columns]
        )

        conn.commit()

        row = conn.execute(
            f"SELECT * FROM {table} WHERE id = ?",
            (cursor.lastrowid,)
        ).fetchone()

        return dict(row)


def list_rows(
    table: str,
    limit: int = 100
) -> list[dict[str, Any]]:

    with get_connection() as conn:

        rows = conn.execute(
            f"SELECT * FROM {table} ORDER BY id DESC LIMIT ?",
            (limit,)
        ).fetchall()

        return [dict(row) for row in rows]


# =====================================================
# MEMBERSHIP PLANS
# =====================================================

PLANS = [
    {
        "name": "Basic",
        "monthly_price": 49,
        "quarterly_price": 132,
        "half_yearly_price": 240,
        "yearly_price": 440,
        "currency": "USD",
        "features": [
            "Gym floor access",
            "Locker and shower access",
            "Fitness assessment",
            "BENZ assistant",
        ],
    },
    {
        "name": "Premium",
        "monthly_price": 89,
        "quarterly_price": 240,
        "half_yearly_price": 438,
        "yearly_price": 799,
        "currency": "USD",
        "features": [
            "Everything in Basic",
            "Group classes",
            "Body composition scans",
            "2 PT sessions per quarter",
        ],
    },
    {
        "name": "Elite",
        "monthly_price": 149,
        "quarterly_price": 399,
        "half_yearly_price": 730,
        "yearly_price": 1340,
        "currency": "USD",
        "features": [
            "Everything in Premium",
            "4 PT sessions per month",
            "Priority booking",
            "Nutrition check-ins",
        ],
    },
]


# =====================================================
# GYM FAQ KNOWLEDGE
# =====================================================

FAQS = [
    {
        "question": "What is POWER HOUSE?",
        "answer": (
            "POWER HOUSE is a fitness club concept with strength "
            "and cardio areas, group classes, personal training, "
            "fitness calculators, nutrition information and BENZ."
        ),
    },
    {
        "question": "What are the gym opening hours?",
        "answer": (
            "The sample timetable lists Monday to Saturday "
            "from 5:00 AM to 11:00 PM and Sunday from "
            "6:00 AM to 9:00 PM. Confirm holiday timings."
        ),
    },
    {
        "question": "Where is POWER HOUSE located?",
        "answer": (
            "The website currently shows a placeholder address: "
            "742 Apex Performance Blvd, Metro District, Suite 100. "
            "Replace this with the real gym address before launch."
        ),
    },
    {
        "question": "How can I contact the gym?",
        "answer": (
            "The contact section currently contains sample contact "
            "information. Update it with the gym's real details."
        ),
    },
    {
        "question": "What membership plans are available?",
        "answer": (
            "The website has Basic, Premium and Elite sample plans. "
            "Displayed monthly prices are $49, $89 and $149. "
            "These are sample values, not confirmed live prices."
        ),
    },
    {
        "question": "What does the Basic plan include?",
        "answer": (
            "The sample Basic plan includes gym floor access, "
            "locker and shower access, fitness assessment "
            "and BENZ assistant access."
        ),
    },
    {
        "question": "What does the Premium plan include?",
        "answer": (
            "The sample Premium plan includes Basic benefits, "
            "group classes, body composition scans and "
            "two personal training sessions per quarter."
        ),
    },
    {
        "question": "What does the Elite plan include?",
        "answer": (
            "The sample Elite plan includes Premium benefits, "
            "four personal training sessions per month, "
            "priority booking and nutrition check-ins."
        ),
    },
    {
        "question": "Are the membership prices final?",
        "answer": (
            "No. The website labels these as sample rates. "
            "Confirm the real price and currency with the gym team."
        ),
    },
    {
        "question": "Are there discounted billing options?",
        "answer": (
            "The sample pricing page shows quarterly, half-yearly "
            "and yearly billing options. Confirm final offers."
        ),
    },
    {
        "question": "How do I register for membership?",
        "answer": (
            "Open Booking & Contact, choose Membership Enquiry, "
            "enter your details and preferred plan, then submit."
        ),
    },
    {
        "question": "Is a free trial available?",
        "answer": (
            "The website includes a Free 1-Day Trial form. "
            "Enter your contact details and preferred visit date."
        ),
    },
    {
        "question": "Can I book a personal trainer?",
        "answer": (
            "Use the Personal Trainer tab in Booking & Contact. "
            "Select a trainer, date and time slot."
        ),
    },
    {
        "question": "Who are the trainers?",
        "answer": (
            "Sample profiles include Marcus Vance, Elena Rostova, "
            "Vikram Nair and Maya Lin. These are sample profiles."
        ),
    },
    {
        "question": "What workout programs are offered?",
        "answer": (
            "The website lists weight training, strength training, "
            "bodybuilding, cardio, HIIT, CrossFit, yoga, Zumba, "
            "personal training and functional training."
        ),
    },
    {
        "question": "Is there a beginner workout program?",
        "answer": (
            "Yes. Start with manageable full-body sessions, "
            "learn correct technique and increase training load "
            "gradually. Ask a qualified trainer for help."
        ),
    },
    {
        "question": "How often should a beginner work out?",
        "answer": (
            "A common starting point is 2-3 strength sessions "
            "per week with recovery days between sessions."
        ),
    },
    {
        "question": "How can I work toward weight loss?",
        "answer": (
            "Focus on consistent activity, strength training, "
            "balanced meals, adequate sleep and sustainable habits. "
            "Avoid crash diets."
        ),
    },
    {
        "question": "How can I build muscle?",
        "answer": (
            "Use progressive resistance training, sufficient "
            "protein and calories, good technique and recovery."
        ),
    },
    {
        "question": "What is a good vegetarian protein source?",
        "answer": (
            "Vegetarian protein options include paneer, tofu, "
            "soya chunks, lentils, chickpeas, beans, milk "
            "and Greek yogurt."
        ),
    },
    {
        "question": "What are some non-vegetarian protein sources?",
        "answer": (
            "Common options include eggs, chicken, fish and "
            "lean meats. Combine them with balanced meals."
        ),
    },
    {
        "question": "How much protein do I need?",
        "answer": (
            "Protein needs depend on body size, activity, goals "
            "and health. A registered dietitian can personalise it."
        ),
    },
    {
        "question": "What is BMI?",
        "answer": (
            "BMI means Body Mass Index. It is calculated from "
            "weight and height. It is a broad screening measure, "
            "not a medical diagnosis."
        ),
    },
    {
        "question": "What is BMR?",
        "answer": (
            "BMR estimates the energy your body uses at rest "
            "to support basic functions."
        ),
    },
    {
        "question": "What is TDEE or daily calorie requirement?",
        "answer": (
            "TDEE estimates total daily energy expenditure, "
            "including activity. Treat calculator results as estimates."
        ),
    },
    {
        "question": "How much water should I drink?",
        "answer": (
            "Hydration needs vary with body size, activity, "
            "climate and health. Drink regularly and replace "
            "fluids lost through sweating."
        ),
    },
    {
        "question": "What facilities are available?",
        "answer": (
            "The website describes strength and weight-training "
            "areas, cardio zone, personal-training area, group "
            "studio, lockers and showers. Confirm actual availability."
        ),
    },
    {
        "question": "Can I join group classes?",
        "answer": (
            "The sample Premium and Elite plans list group-class "
            "access, including HIIT, CrossFit, yoga and Zumba."
        ),
    },
    {
        "question": "How do I send a message to the gym?",
        "answer": (
            "Go to Booking & Contact, select Contact Us, "
            "enter your details and submit the form."
        ),
    },
    {
        "question": "Does BENZ provide medical advice?",
        "answer": (
            "No. BENZ provides general fitness information only. "
            "It cannot diagnose conditions or replace professional "
            "medical advice."
        ),
    },
]


# =====================================================
# HEALTH CHECK
# =====================================================

@app.get("/api/health")
def health() -> dict[str, Any]:

    rag_status = rag_service.status()

    return {
        "status": "ok",
        "service": "POWER HOUSE API",
        "timestamp": utc_now(),
        "benz_mode": (
            "gemini_agentic"
            if GOOGLE_API_KEY
            else "unavailable"
        ),
        "benz_model": BENZ_MODEL,
        "rag_mode": rag_status.get("status", "unavailable"),
        "rag_chunks": rag_status.get("total_chunks", 0),
    }


# =====================================================
# RAG STATUS AND SEARCH
# =====================================================

@app.get("/api/rag/status")
def get_rag_status() -> dict[str, Any]:

    result = rag_service.status()

    result["gemini_key_configured"] = bool(GOOGLE_API_KEY)

    if RAG_BOOTSTRAP_ERROR:
        result["startup_indexing_error"] = RAG_BOOTSTRAP_ERROR

    return result


@app.post("/api/rag/search")
async def search_rag(
    payload: RAGSearchRequest
) -> dict[str, Any]:

    if not GOOGLE_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured."
        )

    try:

        matches = await rag_service.search(
            payload.query.strip(),
            payload.top_k
        )

    except Exception as exc:

        logger.exception("Gemini RAG search failed")

        raise HTTPException(
            status_code=503,
            detail=f"RAG search unavailable: {str(exc)[:180]}"
        ) from exc

    return {
        "query": payload.query.strip(),
        "match_count": len(matches),
        "matches": matches,
    }


# =====================================================
# REINDEX SAMPLE PDF
# =====================================================

@app.post(
    "/api/rag/reindex-sample",
    dependencies=[Depends(require_admin)]
)
async def reindex_sample_pdf() -> dict[str, Any]:

    global RAG_BOOTSTRAP_ERROR

    if not GOOGLE_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured."
        )

    if not RAG_PDF_PATH.exists():
        raise HTTPException(
            status_code=404,
            detail="POWER HOUSE knowledge PDF was not found."
        )

    try:

        result = await rag_service.ingest_pdf_bytes(
            RAG_PDF_PATH.read_bytes(),
            RAG_PDF_PATH.name,
            replace_existing=True
        )

        RAG_BOOTSTRAP_ERROR = None

        return {
            "message": "Sample PDF indexed successfully using Gemini.",
            **result,
            "rag_status": rag_service.status(),
        }

    except ValueError as exc:

        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    except Exception as exc:

        logger.exception("Sample PDF indexing failed")

        raise HTTPException(
            status_code=503,
            detail=f"PDF indexing failed: {str(exc)[:180]}"
        ) from exc


# =====================================================
# UPLOAD PDF
# =====================================================

@app.post(
    "/api/rag/upload",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_admin)]
)
async def upload_rag_pdf(
    file: UploadFile = File(...)
) -> dict[str, Any]:

    if not GOOGLE_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured."
        )

    original_name = Path(
        file.filename or "knowledge.pdf"
    ).name

    if not original_name.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are supported."
        )

    try:

        pdf_bytes = await file.read(
            10 * 1024 * 1024 + 1
        )

        if len(pdf_bytes) > 10 * 1024 * 1024:
            raise HTTPException(
                status_code=413,
                detail="PDF maximum size is 10 MB."
            )

        safe_name = re.sub(
            r"[^A-Za-z0-9._-]+",
            "_",
            original_name
        )[:100] or "knowledge.pdf"

        stored_path = (
            RAG_UPLOAD_DIR /
            f"{uuid.uuid4().hex}_{safe_name}"
        )

        result = await rag_service.ingest_pdf_bytes(
            pdf_bytes,
            safe_name,
            replace_existing=False
        )

        stored_path.write_bytes(pdf_bytes)

        return {
            "message": "PDF uploaded and indexed successfully.",
            "stored_file": stored_path.name,
            **result,
            "rag_status": rag_service.status(),
        }

    except ValueError as exc:

        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    except HTTPException:
        raise

    except Exception as exc:

        logger.exception("PDF upload failed")

        raise HTTPException(
            status_code=503,
            detail=f"PDF indexing failed: {str(exc)[:180]}"
        ) from exc

    finally:
        await file.close()


# =====================================================
# PLANS AND FAQ APIs
# =====================================================

@app.get("/api/plans")
def get_plans() -> dict[str, Any]:

    return {
        "count": len(PLANS),
        "plans": PLANS,
        "note": (
            "Prices are sample website values and "
            "must be confirmed before launch."
        ),
    }


@app.get("/api/faqs")
def get_faqs() -> dict[str, Any]:

    return {
        "count": len(FAQS),
        "faqs": FAQS,
    }


# =====================================================
# BENZ RATE LIMIT
# =====================================================

def _check_benz_rate_limit(request: Request) -> None:

    client_ip = (
        request.client.host
        if request.client
        else "unknown"
    )

    now = monotonic()

    timestamps = _BENZ_REQUESTS[client_ip]

    while timestamps and now - timestamps[0] >= 60:
        timestamps.popleft()

    if len(timestamps) >= BENZ_RATE_LIMIT_PER_MINUTE:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "BENZ is receiving too many messages. "
                "Please try again in a minute."
            )
        )

    timestamps.append(now)


# =====================================================
# BENZ AGENTIC AI CHAT
# =====================================================

@app.post("/api/chat")
@app.post("/api/benz-chat")
async def benz_chat(
    payload: ChatRequest,
    request: Request
) -> dict[str, Any]:

    message = payload.message.strip()

    if not message:
        raise HTTPException(
            status_code=422,
            detail="Message cannot be empty."
        )

    _check_benz_rate_limit(request)

    if not GOOGLE_API_KEY:
        return {
            "reply": (
                "BENZ AI is not configured right now. "
                "Please contact the website administrator."
            ),
            "matched_question": None,
            "mode": "llm_unavailable",
            "sources": [],
            "notice": "Gemini API key is not configured.",
        }

    safe_history: list[dict[str, str]] = []

    for item in payload.history[-10:]:

        if not isinstance(item, dict):
            continue

        role = item.get("role")
        content = item.get("content")

        if (
            role in {"user", "assistant"}
            and isinstance(content, str)
            and content.strip()
        ):
            safe_history.append({
                "role": role,
                "content": content.strip()[:1200],
            })

    safe_history = safe_history[-8:]

    try:

        result = await run_benz_agent(
            message=message,
            history=safe_history,
            rag_service=rag_service,
            plans=PLANS,
            faqs=FAQS,
        )

        return {
            "reply": result.get("reply", ""),
            "matched_question": None,
            "mode": "gemini_agentic_rag",
            "model": result.get("model", BENZ_MODEL),
            "sources": result.get("sources", []),
        }

    except Exception:

        logger.exception("BENZ Agent execution failed")

        return {
            "reply": (
                "I'm having trouble reaching the BENZ AI service "
                "right now. Please try again in a moment."
            ),
            "matched_question": None,
            "mode": "llm_error",
            "sources": [],
            "notice": (
                "The Gemini Agent service is temporarily unavailable."
            ),
        }


# =====================================================
# MEMBERSHIP ENQUIRY APIs
# =====================================================

@app.post(
    "/api/members",
    status_code=status.HTTP_201_CREATED
)
def create_member(
    payload: MemberCreate
) -> dict[str, Any]:

    data = payload.model_dump()

    data["email"] = clean_email(data["email"])
    data["phone"] = clean_phone(data["phone"])
    data["name"] = data["name"].strip()
    data["plan"] = data["plan"].strip()
    data["goal"] = data["goal"].strip()
    data["created_at"] = utc_now()

    record = insert_row("members", data)

    return {
        "message": "Membership enquiry saved successfully.",
        "member": record,
    }


@app.get(
    "/api/members",
    dependencies=[Depends(require_admin)]
)
def get_members(
    limit: int = 100
) -> dict[str, Any]:

    rows = list_rows(
        "members",
        max(1, min(limit, 500))
    )

    return {
        "count": len(rows),
        "members": rows,
    }


@app.get(
    "/api/members/{member_id}",
    dependencies=[Depends(require_admin)]
)
def get_member(member_id: int) -> dict[str, Any]:

    with get_connection() as conn:

        row = conn.execute(
            "SELECT * FROM members WHERE id = ?",
            (member_id,)
        ).fetchone()

    if not row:
        raise HTTPException(
            status_code=404,
            detail="Member not found."
        )

    return {"member": dict(row)}


@app.put(
    "/api/members/{member_id}",
    dependencies=[Depends(require_admin)]
)
def update_member(
    member_id: int,
    payload: MemberUpdate
) -> dict[str, Any]:

    updates = payload.model_dump(exclude_unset=True)

    if not updates:
        raise HTTPException(
            status_code=400,
            detail="Provide at least one field to update."
        )

    if "email" in updates and updates["email"] is not None:
        updates["email"] = clean_email(updates["email"])

    if "phone" in updates and updates["phone"] is not None:
        updates["phone"] = clean_phone(updates["phone"])

    for key in ["name", "plan", "goal", "status"]:

        if key in updates and isinstance(updates[key], str):
            updates[key] = updates[key].strip()

    assignments = ", ".join(
        f"{key} = ?" for key in updates
    )

    with get_connection() as conn:

        cursor = conn.execute(
            f"UPDATE members SET {assignments} WHERE id = ?",
            [*updates.values(), member_id]
        )

        conn.commit()

        row = conn.execute(
            "SELECT * FROM members WHERE id = ?",
            (member_id,)
        ).fetchone()

    if cursor.rowcount == 0:
        raise HTTPException(
            status_code=404,
            detail="Member not found."
        )

    return {
        "message": "Member updated successfully.",
        "member": dict(row),
    }


@app.delete(
    "/api/members/{member_id}",
    dependencies=[Depends(require_admin)]
)
def delete_member(member_id: int) -> dict[str, str]:

    with get_connection() as conn:

        cursor = conn.execute(
            "DELETE FROM members WHERE id = ?",
            (member_id,)
        )

        conn.commit()

    if cursor.rowcount == 0:
        raise HTTPException(
            status_code=404,
            detail="Member not found."
        )

    return {"message": "Member deleted successfully."}


# =====================================================
# TRAINER BOOKING APIs
# =====================================================

@app.post(
    "/api/trainer-bookings",
    status_code=status.HTTP_201_CREATED
)
def create_trainer_booking(
    payload: TrainerBookingCreate
) -> dict[str, Any]:

    data = payload.model_dump()

    data["booking_date"] = data["booking_date"].isoformat()
    data["email"] = clean_email(data["email"])
    data["phone"] = clean_phone(data["phone"])
    data["created_at"] = utc_now()

    record = insert_row("trainer_bookings", data)

    return {
        "message": "Trainer session request saved successfully.",
        "booking": record,
    }


@app.get(
    "/api/trainer-bookings",
    dependencies=[Depends(require_admin)]
)
def get_trainer_bookings(
    limit: int = 100
) -> dict[str, Any]:

    rows = list_rows(
        "trainer_bookings",
        max(1, min(limit, 500))
    )

    return {
        "count": len(rows),
        "bookings": rows,
    }


# =====================================================
# FREE TRIAL BOOKING APIs
# =====================================================

@app.post(
    "/api/trial-bookings",
    status_code=status.HTTP_201_CREATED
)
def create_trial_booking(
    payload: TrialBookingCreate
) -> dict[str, Any]:

    data = payload.model_dump()

    data["visit_date"] = data["visit_date"].isoformat()
    data["email"] = clean_email(data["email"])
    data["phone"] = clean_phone(data["phone"])
    data["created_at"] = utc_now()

    record = insert_row("trial_bookings", data)

    return {
        "message": "Free trial request saved successfully.",
        "booking": record,
    }


@app.get(
    "/api/trial-bookings",
    dependencies=[Depends(require_admin)]
)
def get_trial_bookings(
    limit: int = 100
) -> dict[str, Any]:

    rows = list_rows(
        "trial_bookings",
        max(1, min(limit, 500))
    )

    return {
        "count": len(rows),
        "bookings": rows,
    }


# =====================================================
# CONTACT APIs
# =====================================================

@app.post(
    "/api/contact",
    status_code=status.HTTP_201_CREATED
)
def create_contact_message(
    payload: ContactCreate
) -> dict[str, Any]:

    data = payload.model_dump()

    data["email"] = clean_email(data["email"])
    data["created_at"] = utc_now()

    record = insert_row("contact_messages", data)

    return {
        "message": "Your message was sent successfully.",
        "contact": {
            "id": record["id"],
            "status": record["status"],
        },
    }


@app.get(
    "/api/contact",
    dependencies=[Depends(require_admin)]
)
def get_contact_messages(
    limit: int = 100
) -> dict[str, Any]:

    rows = list_rows(
        "contact_messages",
        max(1, min(limit, 500))
    )

    return {
        "count": len(rows),
        "messages": rows,
    }


# =====================================================
# NEWSLETTER APIs
# =====================================================

@app.post(
    "/api/newsletter",
    status_code=status.HTTP_201_CREATED
)
def subscribe_newsletter(
    payload: NewsletterCreate
) -> dict[str, str]:

    email = clean_email(payload.email)

    try:

        insert_row(
            "newsletter_subscribers",
            {
                "email": email,
                "created_at": utc_now(),
            }
        )

    except sqlite3.IntegrityError:

        return {
            "message": "This email is already subscribed."
        }

    return {
        "message": (
            "You are subscribed to the POWER HOUSE newsletter."
        )
    }


# =====================================================
# ADMIN DASHBOARD STATISTICS
# =====================================================

@app.get(
    "/api/dashboard/stats",
    dependencies=[Depends(require_admin)]
)
def dashboard_stats() -> dict[str, Any]:

    with get_connection() as conn:

        totals = {}

        tables = [
            "members",
            "trainer_bookings",
            "trial_bookings",
            "contact_messages",
            "newsletter_subscribers",
        ]

        for table in tables:

            totals[table] = conn.execute(
                f"SELECT COUNT(*) AS total FROM {table}"
            ).fetchone()["total"]

    return {"stats": totals}


# =====================================================
# FRONTEND STATIC FILE SERVING
# =====================================================

@app.get("/", include_in_schema=False)
def serve_home() -> FileResponse:

    return FileResponse(
        ROOT_DIR / "index.html"
    )


@app.get("/style.css", include_in_schema=False)
def serve_styles() -> FileResponse:

    return FileResponse(
        ROOT_DIR / "style.css",
        media_type="text/css"
    )


@app.get("/script.js", include_in_schema=False)
def serve_script() -> FileResponse:

    return FileResponse(
        ROOT_DIR / "script.js",
        media_type="application/javascript"
    )


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> dict[str, str]:

    return {
        "message": "No custom favicon configured."
    }
