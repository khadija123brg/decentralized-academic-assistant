/**
 * ragService.js — Pipeline RAG in-memory avec Ollama
 *
 * Assure-toi qu'Ollama tourne : ollama serve
 * Et que le modèle est installé : ollama pull llama3
 */

import dotenv from "dotenv";
dotenv.config();

const OLLAMA_URL   = process.env.OLLAMA_URL   || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3";

// ── Vector store en mémoire ───────────────────────────────────────────────────
const vectorStore = [];
let vocab = [];

// ── Embeddings bag-of-words (cosine similarity) ───────────────────────────────
function tokenize(text) {
    return text.toLowerCase()
        .replace(/[^\w\s]/g, "")
        .split(/\s+/)
        .filter(t => t.length > 2);
}

function buildVector(tokens, vocab) {
    const vec = new Array(vocab.length).fill(0);
    for (const t of tokens) {
        const idx = vocab.indexOf(t);
        if (idx >= 0) vec[idx]++;
    }
    return vec;
}

function cosineSimilarity(a, b) {
    let dot = 0, normA = 0, normB = 0;
    for (let i = 0; i < a.length; i++) {
        dot   += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dot / denom;
}

function rebuildEmbeddings() {
    for (const entry of vectorStore) {
        entry.embedding = buildVector(tokenize(entry.text), vocab);
    }
}

// ── API publique ──────────────────────────────────────────────────────────────

export function indexAnnouncement({ id, content, contentHash, category, targetGroup, timestamp }) {
    const text   = content || contentHash;
    const tokens = tokenize(text);

    for (const t of tokens) {
        if (!vocab.includes(t)) vocab.push(t);
    }

    vectorStore.push({ id, text, contentHash, category, targetGroup, timestamp, embedding: [] });
    rebuildEmbeddings();
    console.log(`[RAG] Indexed announcement #${id} (${vectorStore.length} total)`);
}

export function retrieve(query, studentGroup, k = 3) {
    if (vectorStore.length === 0) return [];

    const qVec = buildVector(tokenize(query), vocab);

    return vectorStore
        .filter(e => e.targetGroup === "all" || e.targetGroup === studentGroup)
        .map(e => ({ ...e, score: cosineSimilarity(qVec, e.embedding) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, k);
}

export async function askAgent(question, studentAddress, studentGroup) {
    const chunks = retrieve(question, studentGroup, 4);

    const context = chunks.length > 0
        ? chunks.map(c =>
            `[Annonce #${c.id} — ${c.category} — Groupe: ${c.targetGroup}]\n${c.text}`
        ).join("\n\n")
        : "Aucune annonce trouvée.";

    const prompt = `Tu es l'assistant académique du cours. Réponds uniquement en te basant sur les annonces ci-dessous.
Si l'information n'est pas dans les annonces, dis-le clairement. Ne jamais inventer.

Étudiant: ${studentAddress} | Groupe: ${studentGroup || "inconnu"}

Annonces disponibles:
${context}

Question de l'étudiant: ${question}

Réponse:`;

    // Appel Ollama API (compatible OpenAI)
    const response = await fetch(`${OLLAMA_URL}/api/generate`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            model:  OLLAMA_MODEL,
            prompt,
            stream: false,
        }),
    });

    if (!response.ok) {
        const err = await response.text();
        throw new Error(`Ollama error ${response.status}: ${err}`);
    }

    const data = await response.json();
    return data.response?.trim() || "Désolé, je n'ai pas pu générer une réponse.";
}

export function clearIndex() {
    vectorStore.length = 0;
    vocab = [];
}

export function getIndexSize() {
    return vectorStore.length;
}
