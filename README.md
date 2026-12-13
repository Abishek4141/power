# POWER HOUSE - Full-Stack Gym Website with BENZ RAG

A full-stack POWER HOUSE gym website with a Python FastAPI backend, SQLite forms database, OpenAI-powered BENZ assistant, and an end-to-end PDF-based Retrieval-Augmented Generation (RAG) pipeline.

## Technology stack

- Frontend: HTML, CSS and vanilla JavaScript
- Backend: Python + FastAPI
- Forms database: SQLite
- LLM: OpenAI Responses API
- PDF text extraction: pypdf
- Chunking: overlapping character chunks with page metadata
- Embeddings: OpenAI `text-embedding-3-small`
- Vector database: ChromaDB (persistent local collection)

## What happens in the RAG pipeline?

1. A source PDF is read page by page with pypdf.
2. Extracted text is cleaned and split into chunks (default 900 characters with 150 characters of overlap).
3. Each chunk is converted into a vector with OpenAI `text-embedding-3-small`.
4. Chunk text, vector, source filename, page and chunk number are stored in the ChromaDB collection `power_house_knowledge`.
5. When a visitor asks BENZ a question, the question is embedded with the same embedding model.
6. ChromaDB performs cosine-similarity search and returns up to four relevant chunks.
7. The retrieved passages are sent with the visitor's question to the OpenAI Responses API. BENZ answers using the retrieved information and returns the source PDF/page references.

The sample PDF is bundled at `knowledge/POWER_HOUSE_GYM_KNOWLEDGE.pdf`. When the backend starts and `OPENAI_API_KEY` is available, the sample PDF is automatically indexed if its chunks are not already present in ChromaDB.

## Important demo-data notice

The bundled knowledge PDF mirrors the values already shown in the supplied demo website. Its prices, opening hours, address, phone, trainer names and profiles, and promotional statistics are explicitly sample or placeholder content. BENZ is instructed to identify them as sample values and not claim they are verified real-world business facts. Replace the PDF and its Markdown source before using the site with real customers.

## Run locally on Windows

Node.js is not required. Python 3.11 is recommended for this starter project.

1. Install Python 3.11 from <https://www.python.org/downloads/> and enable **Add Python to PATH** during setup.
2. Extract the ZIP and open the `POWER_HOUSE-main` folder.
3. Copy `.env.example` to `.env` and add your private OpenAI API key. Keep `.env` out of GitHub.
4. Double-click `run_windows.bat`. The script creates `.venv`, installs `requirements.txt`, then starts FastAPI.
5. Open <http://127.0.0.1:8000> for the website.
6. Open <http://127.0.0.1:8000/docs> for API testing.
7. Open <http://127.0.0.1:8000/api/rag/status> to check whether the sample PDF was indexed.

Manual setup if needed:

```bat
py -3.11 -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements.txt
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Keep the terminal open while the website is running. Press `Ctrl+C` to stop it.

## Environment variables

Required for live BENZ and RAG:

| Key | Value |
|---|---|
| `OPENAI_API_KEY` | Your private OpenAI API key |

Required for protected admin endpoints and PDF upload:

| Key | Value |
|---|---|
| `ADMIN_API_KEY` | A long private admin secret that you create |

Optional RAG settings (the defaults work for the bundled sample PDF):

| Key | Default | Purpose |
|---|---|---|
| `RAG_EMBEDDING_MODEL` | `text-embedding-3-small` | Embedding model used for both document chunks and questions |
| `RAG_CHUNK_SIZE` | `900` | Maximum approximate characters per chunk |
| `RAG_CHUNK_OVERLAP` | `150` | Approximate overlapping characters between chunks |
| `RAG_TOP_K` | `4` | Maximum relevant chunks retrieved for one question |
| `RAG_MIN_SIMILARITY` | `0.15` | Minimum cosine-similarity score retained by retrieval |
| `CHROMA_DB_PATH` | `data/chroma` | Local persistent ChromaDB folder |
| `RAG_MAX_PDF_PAGES` | `40` | Maximum pages accepted per PDF |

Do not put `OPENAI_API_KEY` in `index.html`, `script.js`, or GitHub. OpenAI API use is billed separately from a ChatGPT subscription. Check API billing and usage limits before public use.

## RAG API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/rag/status` | Check collection, chunk count and indexed PDF sources |
| POST | `/api/rag/search` | Embed a test question and show retrieved chunks and page metadata |
| POST | `/api/rag/reindex-sample` | Re-extract and re-index the bundled sample PDF (admin key required) |
| POST | `/api/rag/upload` | Upload and index another PDF (admin key required) |
| POST | `/api/benz-chat` | Ask BENZ; uses retrieval + LLM and returns source references |
| POST | `/api/chat` | Backward-compatible BENZ chat route |

### Test the RAG flow in Swagger

1. Open `/docs` on your local or live website.
2. Run `GET /api/rag/status`. After startup indexing, expect `status: ready`, a positive `total_chunks`, and `POWER_HOUSE_GYM_KNOWLEDGE.pdf` in `sources`.
3. Run `POST /api/rag/search` with:

   ```json
   {
     "query": "What does the sample Premium plan include?",
     "top_k": 4
   }
   ```

   Expect relevant text chunks, source filenames, page numbers and similarity values.

4. Run `POST /api/benz-chat` with:

   ```json
   {
     "message": "What does the sample Premium plan include?",
     "history": []
   }
   ```

   Expect a BENZ response that uses the retrieved PDF passages. The response `mode` should be `openai_rag` when relevant chunks are retrieved, and `sources` should list the PDF and page.

5. Try another question such as `Who is the CrossFit and Athletic Performance trainer?` or `Does a membership enquiry immediately activate a paid membership?`.

### Re-index the bundled PDF

Use `POST /api/rag/reindex-sample` in `/docs`. Enter your `ADMIN_API_KEY` in the `X-Admin-Key` header parameter when Swagger prompts for it. The response reports pages extracted, chunks created and current vector-store status.

### Upload another PDF

Use `POST /api/rag/upload` in `/docs`, select a PDF file (maximum 10 MB and 40 pages), and enter the `X-Admin-Key` header. Text-based PDFs are supported. Scanned image-only PDFs are rejected with a clear message because OCR is not enabled in this demo.

## Current website APIs

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Service and RAG health |
| GET | `/api/plans` | Membership plans |
| GET | `/api/faqs` | BENZ fallback FAQs |
| POST | `/api/members` | Save membership enquiry |
| GET | `/api/members` | List members (admin key required) |
| GET | `/api/members/{id}` | Get a member (admin key required) |
| PUT | `/api/members/{id}` | Update member (admin key required) |
| DELETE | `/api/members/{id}` | Delete member (admin key required) |
| POST | `/api/trainer-bookings` | Save trainer request |
| GET | `/api/trainer-bookings` | List trainer requests (admin key required) |
| POST | `/api/trial-bookings` | Save free-trial request |
| GET | `/api/trial-bookings` | List trial requests (admin key required) |
| POST | `/api/contact` | Save contact message |
| GET | `/api/contact` | List contact messages (admin key required) |
| POST | `/api/newsletter` | Save newsletter signup |
| GET | `/api/dashboard/stats` | Admin dashboard counts |

## Deploy to Render

The included `render.yaml` has the Python web service, start command, health check and RAG defaults. For an already-created Render Web Service, keep its current settings:

- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
- Health check: `/api/health`

After pushing the updated project to GitHub, Render should deploy the new commit. Keep the existing `OPENAI_API_KEY` and `ADMIN_API_KEY` environment values. No extra RAG secrets are required; all RAG settings have defaults. On the first deployment/start with an OpenAI key, the backend automatically extracts and indexes the bundled PDF.

After deployment, test:

- `https://YOUR-SERVICE.onrender.com/api/health`
- `https://YOUR-SERVICE.onrender.com/api/rag/status`
- `https://YOUR-SERVICE.onrender.com/docs`

### Render storage limitation

ChromaDB's local folder and uploaded PDF copies are stored on the service filesystem. Render free services have ephemeral storage, so uploaded files and generated vectors may be lost after a restart, redeploy or instance replacement. The bundled sample PDF is in GitHub and is automatically indexed again on startup (this uses the embeddings API again if the vector store was lost). For persistent production use, attach persistent storage or move ChromaDB to a persistent/hosted vector database and use a persistent document store.

## Existing website functionality

- Original HTML/CSS visual design and website sections are retained.
- Membership, trainer, free-trial, contact and newsletter requests are saved in SQLite.
- BENZ can use OpenAI LLM with retrieved PDF knowledge and shows PDF/page references when retrieval succeeds.
- If no API key is configured, the previous FAQ fallback remains available.
- Admin CRUD APIs remain protected by `X-Admin-Key`.

## Before real-customer launch

- Replace the demo gym address, phone, email, hours, prices, trainers, programme schedule and promotional statistics.
- Replace `knowledge/POWER_HOUSE_GYM_KNOWLEDGE.pdf` and its Markdown source with verified gym information, then re-index the new PDF.
- Provide a privacy notice explaining that visitor prompts are sent to the OpenAI API when live BENZ is enabled.
- BENZ is not a medical professional; visitors with medical concerns should consult qualified professionals.
- Membership registration stores an enquiry only; it does not charge payment or activate membership.
- Add a proper staff login, anti-spam protection, persistent production databases and monitoring before accepting real customer data.
