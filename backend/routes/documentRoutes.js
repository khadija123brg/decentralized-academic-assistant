import express from "express";
import multer  from "multer";
import {  generateHash } from "../services/hashService.js";
import {
    registerDocument,
    verifyDocument,
} from "../services/blockchainService.js";

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });

// ── POST /api/document — Professeur upload un document ───────────────────────
router.post("/", upload.single("file"), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: "Aucun fichier fourni (champ: file)" });
        }

        const { targetGroup } = req.body;
        if (!targetGroup) {
            return res.status(400).json({ error: "targetGroup manquant" });
        }

        const fileHash =  generateHash(req.file.buffer);
        const fileName = req.file.originalname;

        // Enregistrer le hash on-chain
        const { txHash } = await registerDocument(fileHash, fileName, targetGroup);

        res.json({
            success:     true,
            fileName,
            fileHash,
            targetGroup,
            txHash,
        });

    } catch (err) {
        console.error("[POST /document]", err);
        res.status(500).json({ error: err.message });
    }
});

// ── POST /api/document/verify — Vérifier un document uploadé ────────────────
router.post("/verify", upload.single("file"), async (req, res) => {
    try {
        const { id } = req.body;

        if (!req.file || !id) {
            return res.status(400).json({ error: "Fichier et id requis" });
        }

        const fileHash =  generateHash(req.file.buffer);
        const isValid  = await verifyDocument(id, fileHash);

        res.json({
            id:      Number(id),
            fileHash,
            isValid,
        });

    } catch (err) {
        console.error("[POST /document/verify]", err);
        res.status(500).json({ error: err.message });
    }
});

export default router;
