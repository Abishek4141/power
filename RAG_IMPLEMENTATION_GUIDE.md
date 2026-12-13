# POWER HOUSE BENZ - RAG Implementation Guide

## Architecture

```text
knowledge/POWER_HOUSE_GYM_KNOWLEDGE.pdf
            |
            v
       PDF Extraction (pypdf)
            |
            v
  Page-aware text chunks (900 chars)
       + 150-character overlap
            |
            v
 OpenAI Embeddings: text-embedding-3-small
            |
            v
 ChromaDB collection: power_house_knowledge
            |
   Visitor's question to BENZ
            |
            v
 OpenAI query embedding (same model)
            |
            v
 ChromaDB cosine similarity search (top 4)
            |
            v
 Relevant chunks + question + chat history
            |
            v
     OpenAI Responses API
            |
            v
 BENZ answer + source PDF/page references
```

## The key RAG ideas

- **PDF extraction:** reads selectable text from each PDF page and records the page number.
- **Chunking:** breaks long page text into smaller overlapping passages. Overlap helps preserve context near a chunk boundary.
- **Embedding:** converts each chunk into a numerical vector. The same embedding model must be used for the query and stored chunks.
- **Vector database:** ChromaDB stores each vector together with the original text and metadata.
- **Retrieval:** embeds the visitor's question and searches the nearest vectors using cosine distance.
- **Augmentation:** retrieved passages are added to the LLM instructions as supporting context.
- **Generation:** OpenAI Responses API generates the final natural-language reply.
- **Grounding:** BENZ is told not to invent gym-specific details when the PDF does not contain the answer. When a passage supports the reply, it cites the PDF filename and page.

## Files added or changed for RAG

- `knowledge/POWER_HOUSE_GYM_KNOWLEDGE.pdf` - generated 5-page demo knowledge PDF.
- `knowledge/POWER_HOUSE_GYM_KNOWLEDGE.md` - editable source content for the PDF.
- `backend/rag.py` - PDF parsing, chunking, OpenAI embeddings, ChromaDB indexing and semantic retrieval.
- `backend/main.py` - auto-index on startup, RAG endpoints, and retrieval-augmented BENZ chat.
- `script.js` - displays source PDF/page citations returned by the backend.
- `requirements.txt` - adds pypdf, ChromaDB and multipart upload support.
- `render.yaml` - sets default RAG configuration values.

## Demo prompts

1. What are the sample opening hours on Sunday?
2. What does the sample Premium membership include?
3. How much does the sample Elite plan cost per year?
4. Who is listed as the CrossFit and Athletic Performance trainer?
5. Does a membership enquiry immediately activate a paid membership?
6. Which vegetarian foods are listed as protein sources?
7. What is the difference between BMI, BMR and TDEE?
8. Does the knowledge PDF contain a parking policy?

The last question is a deliberate missing-information test. BENZ should not invent a parking policy; it should say that the current knowledge document does not specify one.

## Important notes

- The sample PDF contains placeholder/demo details only.
- The initial sample PDF is automatically indexed on app startup when `OPENAI_API_KEY` is configured.
- `POST /api/rag/upload` and `POST /api/rag/reindex-sample` require the `X-Admin-Key` header.
- This demo uses a local persistent ChromaDB folder. Render free storage is ephemeral; production deployments need persistent storage or a hosted vector database.
- The RAG pipeline uses OpenAI embeddings and chat generation, so usage is billed to the OpenAI API account.
