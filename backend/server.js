import express from "express";
import cors    from "cors";
import dotenv  from "dotenv";
import path    from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

import announcementRoutes from "./routes/announcementRoutes.js";
import documentRoutes     from "./routes/documentRoutes.js";
import chatRoutes         from "./routes/chatRoutes.js";
import { hasAcknowledged, getUserRole, getUserGroup } from "./services/blockchainService.js";

const app = express();

app.use(cors());
app.use(express.json());

// ── Servir le frontend ────────────────────────────────────────────────────────
app.use("/student",   express.static(path.join(__dirname, "../frontend/student")));
app.use("/professor", express.static(path.join(__dirname, "../frontend/professor")));

// ── Routes API ────────────────────────────────────────────────────────────────
app.use("/api/announcement",  announcementRoutes);
app.use("/api/announcements", announcementRoutes); // alias GET
app.use("/api/document",      documentRoutes);
app.use("/api/chat",          chatRoutes);

// ── GET /api/verify/:id — vérifier une annonce ───────────────────────────────
// (aussi dans announcementRoutes, exposé ici pour raccourci)
app.get("/api/verify/:id", async (req, res) => {
    const { id } = req.params;
    const { hash } = req.query;
    if (!hash) return res.status(400).json({ error: "hash manquant" });

    const { verifyAnnouncementHash } = await import("./services/blockchainService.js");
    const isValid = await verifyAnnouncementHash(id, hash);
    res.json({ id: Number(id), isValid });
});

// ── POST /api/acknowledge/:id — vérifier si déjà acknowledged ────────────────
// Note : la transaction réelle est signée côté client via MetaMask
// Le backend expose juste la lecture
app.get("/api/acknowledge/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { address } = req.query;
        if (!address) return res.status(400).json({ error: "address manquant" });

        const acknowledged = await hasAcknowledged(id, address);
        res.json({ announcementId: Number(id), address, acknowledged });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── GET /api/me — identité d'un wallet ───────────────────────────────────────
app.get("/api/me", async (req, res) => {
    try {
        const { address } = req.query;
        if (!address) return res.status(400).json({ error: "address manquant" });

        const [role, group] = await Promise.all([
            getUserRole(address),
            getUserGroup(address),
        ]);
        res.json({ address, role, group });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/", (req, res) => {
    res.json({
        status:    "ok",
        contracts: {
            roleManager:      process.env.ROLE_MANAGER_ADDRESS,
            announcementLog:  process.env.ANNOUNCEMENT_LOG_ADDRESS,
            documentRegistry: process.env.DOCUMENT_REGISTRY_ADDRESS,
            acknowledgmentLog:process.env.ACKNOWLEDGMENT_LOG_ADDRESS,
        }
    });
});

const PORT = process.env.PORT || 3000;

import "./telegramBot.js";
app.listen(PORT, () => {
    console.log(`✅ Backend running on http://localhost:${PORT}`);
    console.log(`   Student UI  → http://localhost:${PORT}/student`);
    console.log(`   Professor UI→ http://localhost:${PORT}/professor`);
});
