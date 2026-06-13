import express from "express";
import {
    publishAnnouncement,
    getAllAnnouncements,
    verifyAnnouncementHash,
    getAcknowledgmentsForAnnouncement,
    getUserGroup,
} from "../services/blockchainService.js";
import { generateHash } from "../services/hashService.js";
import { indexAnnouncement } from "../services/ragService.js";

const router = express.Router();

// ── POST /api/announcement — Professeur publie une annonce ───────────────────
router.post("/", async (req, res) => {
    try {
        const { content, category, targetGroup, publisherAddress } = req.body;

        if (!content || !category || !targetGroup || !publisherAddress) {
            return res.status(400).json({ error: "Champs manquants : content, category, targetGroup, publisherAddress" });
        }

        const contentHash = generateHash(content);

        // 1. Publication on-chain
        const { txHash } = await publishAnnouncement(contentHash, category, targetGroup);

        // 2. Récupérer l'id depuis le compteur on-chain
        const { getAllAnnouncements: getAll } = await import("../services/blockchainService.js");
        const all = await getAllAnnouncements();
        const newAnnouncement = all[all.length - 1];

        // 3. Indexer dans le vector store RAG (avec le vrai contenu)
        indexAnnouncement({
            id:          newAnnouncement.id,
            content,
            contentHash,
            category,
            targetGroup,
            timestamp:   newAnnouncement.timestamp,
        });

        res.json({
            success: true,
            id:          newAnnouncement.id,
            contentHash,
            txHash,
        });

    } catch (err) {
        console.error("[POST /announcement]", err);
        res.status(500).json({ error: err.message });
    }
});

// ── GET /api/announcements — Liste filtrée par groupe ────────────────────────
router.get("/", async (req, res) => {
    try {
        const { address } = req.query;
        const all = await getAllAnnouncements();

        if (!address) {
            return res.json({ announcements: all });
        }

        const group = await getUserGroup(address);

        const filtered = all.filter(a =>
            a.targetGroup === "all" || a.targetGroup === group
        );

        res.json({ announcements: filtered, group });

    } catch (err) {
        console.error("[GET /announcements]", err);
        res.status(500).json({ error: err.message });
    }
});

// ── GET /api/verify/:id — Vérifier l'intégrité d'une annonce ────────────────
router.get("/verify/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { hash } = req.query;

        if (!hash) {
            return res.status(400).json({ error: "Paramètre 'hash' manquant" });
        }

        const isValid = await verifyAnnouncementHash(id, hash);
        res.json({ id: Number(id), hash, isValid });

    } catch (err) {
        console.error("[GET /verify]", err);
        res.status(500).json({ error: err.message });
    }
});

// ── GET /api/announcement/:id/acknowledgments — Qui a lu cette annonce ───────
router.get("/:id/acknowledgments", async (req, res) => {
    try {
        const acks = await getAcknowledgmentsForAnnouncement(req.params.id);
        res.json({ announcementId: Number(req.params.id), acknowledgments: acks });
    } catch (err) {
        console.error("[GET /acknowledgments]", err);
        res.status(500).json({ error: err.message });
    }
});

export default router;
