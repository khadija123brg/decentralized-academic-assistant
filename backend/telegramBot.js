/**
 * telegramBot.js — Bot Telegram pour l'Assistant Académique Décentralisé
 *
 * Installation :
 *   npm install node-telegram-bot-api
 *
 * Configuration dans backend/.env :
 *   TELEGRAM_BOT_TOKEN=<votre_token_obtenu_via_@BotFather>
 *
 * Lancement :
 *   node telegramBot.js
 *   (ou ajouter dans server.js : import "./telegramBot.js")
 *
 * Commandes disponibles :
 *   /start            — Accueil et aide
 *   /connect <wallet> — Lier son adresse Ethereum
 *   /annonces         — Voir ses annonces (filtrées par groupe)
 *   /ask <question>   — Poser une question à l'IA
 *   /verifier <id>    — Vérifier l'intégrité d'une annonce on-chain
 *   /moi              — Voir son rôle et groupe
 *   /aide             — Afficher l'aide
 */

import TelegramBot from "node-telegram-bot-api";
import dotenv      from "dotenv";
import { getAllAnnouncements, getUserRole, getUserGroup, verifyAnnouncementHash } from "./services/blockchainService.js";
import { askAgent, retrieve } from "./services/ragService.js";

dotenv.config();

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;

if (!TOKEN) {
    console.error("❌ TELEGRAM_BOT_TOKEN manquant dans .env — bot non démarré.");
    process.exit(0); // Ne pas crasher le serveur principal
}

const bot = new TelegramBot(TOKEN, { polling: true });

// ── Base de données en mémoire : chatId → adresse wallet ─────────────────────
// En production, persister dans une DB (SQLite, Redis, etc.)
const walletMap = new Map(); // chatId (string) → "0x..."

// ── Helpers ───────────────────────────────────────────────────────────────────

function getChatWallet(chatId) {
    return walletMap.get(String(chatId)) || null;
}

function isValidAddress(addr) {
    return /^0x[0-9a-fA-F]{40}$/.test(addr);
}

function formatDate(timestamp) {
    return new Date(timestamp * 1000).toLocaleDateString("fr-FR", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit",
    });
}

function categoryEmoji(cat) {
    const map = {
        EXAM: "📝", HW: "📚", INFO: "ℹ️", URGENT: "🚨",
        exam: "📝", hw: "📚", info: "ℹ️", urgent: "🚨",
    };
    return map[cat] || "📢";
}

async function sendSafe(chatId, text, options = {}) {
    try {
        await bot.sendMessage(chatId, text, { parse_mode: "Markdown", ...options });
    } catch (err) {
        console.error("[Telegram] sendMessage error:", err.message);
    }
}

// ── /start ────────────────────────────────────────────────────────────────────
bot.onText(/\/start/, async (msg) => {
    const chatId = msg.chat.id;
    const name   = msg.from?.first_name || "étudiant";

    const wallet = getChatWallet(chatId);
    const walletLine = wallet
        ? `🔗 Wallet connecté : \`${wallet.slice(0, 6)}...${wallet.slice(-4)}\``
        : "⚠️ Aucun wallet connecté — utilise `/connect 0xTonAdresse`";

    await sendSafe(chatId,
`👋 Bonjour *${name}* !

Bienvenue sur l'*Assistant Académique Décentralisé*.

${walletLine}

*Commandes disponibles :*
/connect \`<adresse>\` — Connecter ton wallet Ethereum
/moi — Voir ton rôle et groupe
/annonces — Voir tes annonces du cours
/ask \`<question>\` — Poser une question à l'IA
/verifier \`<id>\` — Vérifier l'intégrité d'une annonce
/aide — Afficher cette aide

_Les annonces sont filtrées selon ton groupe on-chain._`
    );
});

// ── /aide ─────────────────────────────────────────────────────────────────────
bot.onText(/\/aide/, async (msg) => {
    const chatId = msg.chat.id;
    await sendSafe(chatId,
`📖 *Aide — Assistant Académique*

*/connect* \`0xAdresse\`
→ Lie ton wallet Ethereum à ce chat.
Exemple : \`/connect 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC\`

*/moi*
→ Affiche ton rôle (étudiant/professeur/admin) et groupe.

*/annonces*
→ Liste toutes tes annonces (filtrées par groupe).

*/ask* \`<question>\`
→ Pose une question à l'IA. Elle répond en se basant uniquement sur les annonces on-chain.
Exemple : \`/ask Quand est le prochain examen ?\`

*/verifier* \`<id>\`
→ Vérifie l'intégrité on-chain d'une annonce par son ID.
Exemple : \`/verifier 1\`

_Ton identité = ton wallet. Pas de mot de passe._`
    );
});

// ── /connect <adresse> ────────────────────────────────────────────────────────
bot.onText(/\/connect(?:\s+(.+))?/, async (msg, match) => {
    const chatId  = msg.chat.id;
    const address = match?.[1]?.trim();

    if (!address) {
        return sendSafe(chatId,
            "⚠️ Usage : `/connect 0xTonAdresseEthereum`\n" +
            "Exemple : `/connect 0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`"
        );
    }

    if (!isValidAddress(address)) {
        return sendSafe(chatId,
            "❌ Adresse invalide. Une adresse Ethereum commence par `0x` suivi de 40 caractères hexadécimaux."
        );
    }

    // Vérifier le rôle on-chain
    let role, group;
    try {
        [role, group] = await Promise.all([
            getUserRole(address),
            getUserGroup(address),
        ]);
    } catch (err) {
        return sendSafe(chatId, `❌ Erreur blockchain : ${err.message}`);
    }

    if (role === "unknown") {
        return sendSafe(chatId,
            `⚠️ Adresse \`${address}\` non reconnue sur la blockchain.\n` +
            "Demande à l'administrateur de t'assigner un rôle."
        );
    }

    walletMap.set(String(chatId), address);

    const roleLabel = { professor: "👨‍🏫 Professeur", student: "👩‍🎓 Étudiant", admin: "🏛️ Administrateur" }[role] || role;

    await sendSafe(chatId,
`✅ Wallet connecté avec succès !

🔗 Adresse : \`${address.slice(0, 6)}...${address.slice(-4)}\`
👤 Rôle : ${roleLabel}
🏫 Groupe : ${group || "—"}

Utilise /annonces pour voir tes annonces, ou /ask pour poser une question.`
    );
});

// ── /moi ──────────────────────────────────────────────────────────────────────
bot.onText(/\/moi/, async (msg) => {
    const chatId  = msg.chat.id;
    const address = getChatWallet(chatId);

    if (!address) {
        return sendSafe(chatId,
            "⚠️ Aucun wallet connecté.\nUtilise `/connect 0xTonAdresse` d'abord."
        );
    }

    try {
        const [role, group] = await Promise.all([
            getUserRole(address),
            getUserGroup(address),
        ]);

        const roleLabel = {
            professor: "👨‍🏫 Professeur",
            student:   "👩‍🎓 Étudiant",
            admin:     "🏛️ Administrateur",
            unknown:   "❓ Inconnu",
        }[role] || role;

        await sendSafe(chatId,
`👤 *Ton identité on-chain*

🔗 Wallet : \`${address}\`
🎭 Rôle   : ${roleLabel}
🏫 Groupe : ${group || "—"}`
        );
    } catch (err) {
        await sendSafe(chatId, `❌ Erreur : ${err.message}`);
    }
});

// ── /annonces ─────────────────────────────────────────────────────────────────
bot.onText(/\/annonces/, async (msg) => {
    const chatId  = msg.chat.id;
    const address = getChatWallet(chatId);

    if (!address) {
        return sendSafe(chatId,
            "⚠️ Connecte d'abord ton wallet avec `/connect 0xTonAdresse`."
        );
    }

    await sendSafe(chatId, "⏳ Récupération des annonces on-chain...");

    try {
        const group = await getUserGroup(address);
        const all   = await getAllAnnouncements();

        // Filtrer par groupe (comme le web)
        const filtered = all.filter(a =>
            a.targetGroup === "all" || a.targetGroup === group
        );

        if (filtered.length === 0) {
            return sendSafe(chatId,
                group
                    ? `📭 Aucune annonce pour le groupe *${group}* ou pour tous.`
                    : "📭 Aucune annonce disponible."
            );
        }

        // Envoyer les annonces les plus récentes en premier (max 5)
        const recent = [...filtered].reverse().slice(0, 5);

        await sendSafe(chatId,
            `📢 *${filtered.length} annonce(s)* pour ton groupe ` +
            `${group ? `*${group}*` : ""} :\n_(5 plus récentes affichées)_`
        );

        for (const a of recent) {
            const emoji = categoryEmoji(a.category);
            const date  = formatDate(a.timestamp);
            const hash  = a.contentHash.slice(0, 16) + "...";

            await sendSafe(chatId,
`${emoji} *Annonce #${a.id}* — ${a.category}
📅 ${date} | 👥 Groupe : ${a.targetGroup}
🔑 Hash : \`${hash}\`

Utilisez \`/verifier ${a.id}\` pour vérifier son intégrité on-chain.`
            );
        }
    } catch (err) {
        await sendSafe(chatId, `❌ Erreur blockchain : ${err.message}`);
    }
});

// ── /ask <question> ───────────────────────────────────────────────────────────
bot.onText(/\/ask(?:\s+(.+))?/, async (msg, match) => {
    const chatId   = msg.chat.id;
    const question = match?.[1]?.trim();
    const address  = getChatWallet(chatId);

    if (!address) {
        return sendSafe(chatId,
            "⚠️ Connecte d'abord ton wallet avec `/connect 0xTonAdresse`."
        );
    }

    if (!question) {
        return sendSafe(chatId,
            "⚠️ Usage : `/ask <ta question>`\n" +
            "Exemple : `/ask Quand est le prochain examen ?`"
        );
    }

    await sendSafe(chatId, "🤔 Réflexion en cours...");

    try {
        const group  = await getUserGroup(address);
        const answer = await askAgent(question, address, group);

        await sendSafe(chatId,
`🤖 *Assistant IA*

❓ _${question}_

💬 ${answer}`
        );
    } catch (err) {
        // Ollama non lancé → message clair
        if (err.message.includes("fetch") || err.message.includes("ECONNREFUSED")) {
            await sendSafe(chatId,
                "❌ Le service IA (Ollama) n'est pas disponible.\n" +
                "Lance-le avec : `ollama serve` et `ollama pull llama3`"
            );
        } else {
            await sendSafe(chatId, `❌ Erreur IA : ${err.message}`);
        }
    }
});

// ── /verifier <id> ────────────────────────────────────────────────────────────
bot.onText(/\/verifier(?:\s+(\d+))?/, async (msg, match) => {
    const chatId = msg.chat.id;
    const id     = match?.[1];

    if (!id) {
        return sendSafe(chatId,
            "⚠️ Usage : `/verifier <id>`\nExemple : `/verifier 1`"
        );
    }

    await sendSafe(chatId, `⏳ Vérification de l'annonce #${id} on-chain...`);

    try {
        const all  = await getAllAnnouncements();
        const ann  = all.find(a => a.id === Number(id));

        if (!ann) {
            return sendSafe(chatId, `❌ Annonce #${id} introuvable on-chain.`);
        }

        // Re-vérifier le hash on-chain (idempotent)
        const isValid = await verifyAnnouncementHash(id, ann.contentHash);
        const date    = formatDate(ann.timestamp);
        const emoji   = categoryEmoji(ann.category);

        await sendSafe(chatId,
`${emoji} *Annonce #${ann.id}* — ${ann.category}

${isValid ? "✅ *Intégrité vérifiée on-chain*" : "❌ *Hash invalide — données modifiées ?*"}

📅 Publiée le : ${date}
👥 Groupe     : ${ann.targetGroup}
📮 Publiée par : \`${ann.publisher.slice(0, 6)}...${ann.publisher.slice(-4)}\`
🔑 Hash SHA-256 : \`${ann.contentHash.slice(0, 20)}...\``
        );
    } catch (err) {
        await sendSafe(chatId, `❌ Erreur : ${err.message}`);
    }
});

// ── Messages libres (sans commande) → redirige vers /ask ──────────────────────
bot.on("message", async (msg) => {
    if (msg.text?.startsWith("/")) return; // déjà géré par onText
    const chatId  = msg.chat.id;
    const address = getChatWallet(chatId);
    const text    = msg.text?.trim();

    if (!text) return;

    if (!address) {
        return sendSafe(chatId,
            "👋 Connecte ton wallet d'abord : `/connect 0xTonAdresse`\n" +
            "Tape /aide pour voir toutes les commandes."
        );
    }

    // Traiter comme une question IA directe
    await sendSafe(chatId, "🤔 Réflexion...");
    try {
        const group  = await getUserGroup(address);
        const answer = await askAgent(text, address, group);
        await sendSafe(chatId, `🤖 ${answer}`);
    } catch (err) {
        await sendSafe(chatId,
            "❌ Erreur IA. Assure-toi qu'Ollama tourne.\n" +
            "Ou utilise /aide pour les commandes disponibles."
        );
    }
});

// ── Gestion des erreurs de polling ────────────────────────────────────────────
bot.on("polling_error", (err) => {
    if (err.code === "ETELEGRAM" && err.message.includes("401")) {
        console.error("❌ Token Telegram invalide. Vérifie TELEGRAM_BOT_TOKEN dans .env");
    } else {
        console.error("[Telegram polling error]", err.message);
    }
});

console.log("🤖 Bot Telegram démarré — en attente de messages...");

export default bot;