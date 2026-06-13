import express from "express";

import { askAgent }
from "../services/ragService.js";

const router = express.Router();

router.post("/", async (req, res) => {

    const { question } = req.body;

    const answer =
        await askAgent(question);

    res.json({ answer });
});

export default router;