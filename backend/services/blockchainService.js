import {
    createWalletClient,
    createPublicClient,
    http,
    parseAbiItem,
    keccak256,
    toBytes
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import dotenv from "dotenv";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Comptes ───────────────────────────────────────────────────────────────────
// Le backend a besoin de DEUX comptes :
//   - adminAccount  : pour lire les rôles (lecture seule, mais aussi nécessaire)
//   - professorAccount : pour signer publish() et register() (onlyProfessor)
const adminAccount     = privateKeyToAccount(process.env.PRIVATE_KEY);
const professorAccount = privateKeyToAccount(process.env.PROFESSOR_PRIVATE_KEY);

// ── Clients viem ──────────────────────────────────────────────────────────────
export const publicClient = createPublicClient({
    chain: hardhat,
    transport: http(process.env.RPC_URL || "http://127.0.0.1:8545"),
});

// walletClient signataire Admin (pour les futures fonctions admin si besoin)
export const walletClient = createWalletClient({
    account: adminAccount,
    chain: hardhat,
    transport: http(process.env.RPC_URL || "http://127.0.0.1:8545"),
});

// walletClient signataire Professeur — utilisé pour publish() et register()
export const professorWalletClient = createWalletClient({
    account: professorAccount,
    chain: hardhat,
    transport: http(process.env.RPC_URL || "http://127.0.0.1:8545"),
});

// ── Charger les ABIs depuis les artefacts Hardhat ─────────────────────────────
function loadAbi(contractName) {
    const artifactPath = join(
        __dirname,
        "../../blockchain/artifacts/contracts",
        `${contractName}.sol`,
        `${contractName}.json`
    );
    const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
    return artifact.abi;
}

const roleManagerAbi      = loadAbi("RoleManager");
const announcementLogAbi  = loadAbi("AnnouncementLog");
const documentRegistryAbi = loadAbi("DocumentRegistry");
const acknowledgmentLogAbi= loadAbi("AcknowledgmentLog");

// ── Adresses des contrats ─────────────────────────────────────────────────────
const ROLE_MANAGER_ADDRESS       = process.env.ROLE_MANAGER_ADDRESS;
const ANNOUNCEMENT_LOG_ADDRESS   = process.env.ANNOUNCEMENT_LOG_ADDRESS;
const DOCUMENT_REGISTRY_ADDRESS  = process.env.DOCUMENT_REGISTRY_ADDRESS;
const ACKNOWLEDGMENT_LOG_ADDRESS = process.env.ACKNOWLEDGMENT_LOG_ADDRESS;

// ── Rôles (keccak256 identiques au contrat Solidity) ─────────────────────────
const PROFESSOR_ROLE     = keccak256(toBytes("PROFESSOR_ROLE"));
const STUDENT_ROLE       = keccak256(toBytes("STUDENT_ROLE"));
const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";

// ════════════════════════════════════════════════════════════════════════════
// RoleManager — hasRole() (AccessControl OpenZeppelin)
// ════════════════════════════════════════════════════════════════════════════

export async function getUserRole(address) {
    const [isProfessor, isStudent, isAdmin] = await Promise.all([
        publicClient.readContract({
            address: ROLE_MANAGER_ADDRESS,
            abi: roleManagerAbi,
            functionName: "hasRole",
            args: [PROFESSOR_ROLE, address],
        }),
        publicClient.readContract({
            address: ROLE_MANAGER_ADDRESS,
            abi: roleManagerAbi,
            functionName: "hasRole",
            args: [STUDENT_ROLE, address],
        }),
        publicClient.readContract({
            address: ROLE_MANAGER_ADDRESS,
            abi: roleManagerAbi,
            functionName: "hasRole",
            args: [DEFAULT_ADMIN_ROLE, address],
        }),
    ]);

    if (isAdmin)     return "admin";
    if (isProfessor) return "professor";
    if (isStudent)   return "student";
    return "unknown";
}

export async function getUserGroup(address) {
    return publicClient.readContract({
        address: ROLE_MANAGER_ADDRESS,
        abi: roleManagerAbi,
        functionName: "getGroup",
        args: [address],
    });
}

// ════════════════════════════════════════════════════════════════════════════
// AnnouncementLog — signé par le compte PROFESSOR
// ════════════════════════════════════════════════════════════════════════════

export async function publishAnnouncement(contentHash, category, targetGroup) {
    // Utilise professorWalletClient car le contrat exige onlyProfessor
    const hash = await professorWalletClient.writeContract({
        address: ANNOUNCEMENT_LOG_ADDRESS,
        abi: announcementLogAbi,
        functionName: "publish",
        args: [contentHash, category, targetGroup],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    return { txHash: hash, receipt };
}

export async function getAnnouncementById(id) {
    return publicClient.readContract({
        address: ANNOUNCEMENT_LOG_ADDRESS,
        abi: announcementLogAbi,
        functionName: "getAnnouncement",
        args: [BigInt(id)],
    });
}

export async function verifyAnnouncementHash(id, hash) {
    return publicClient.readContract({
        address: ANNOUNCEMENT_LOG_ADDRESS,
        abi: announcementLogAbi,
        functionName: "verify",
        args: [BigInt(id), hash],
    });
}

export async function getAllAnnouncements() {
    const counter = await publicClient.readContract({
        address: ANNOUNCEMENT_LOG_ADDRESS,
        abi: announcementLogAbi,
        functionName: "counter",
        args: [],
    });

    const announcements = [];
    for (let i = 1n; i <= counter; i++) {
        const a = await getAnnouncementById(i);
        announcements.push({
            id:          Number(a.id),
            contentHash: a.contentHash,
            category:    a.category,
            targetGroup: a.targetGroup,
            timestamp:   Number(a.timestamp),
            publisher:   a.publisher,
        });
    }
    return announcements;
}

// ════════════════════════════════════════════════════════════════════════════
// DocumentRegistry — signé par le compte PROFESSOR
// ════════════════════════════════════════════════════════════════════════════

export async function registerDocument(fileHash, fileName, targetGroup) {
    // Utilise professorWalletClient car le contrat exige onlyProfessor
    const hash = await professorWalletClient.writeContract({
        address: DOCUMENT_REGISTRY_ADDRESS,
        abi: documentRegistryAbi,
        functionName: "register",
        args: [fileHash, fileName, targetGroup],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    return { txHash: hash, receipt };
}

export async function verifyDocument(id, fileHash) {
    return publicClient.readContract({
        address: DOCUMENT_REGISTRY_ADDRESS,
        abi: documentRegistryAbi,
        functionName: "verifyDocument",
        args: [BigInt(id), fileHash],
    });
}

// ════════════════════════════════════════════════════════════════════════════
// AcknowledgmentLog (lecture seule côté backend — la tx est signée via MetaMask)
// ════════════════════════════════════════════════════════════════════════════

export async function hasAcknowledged(announcementId, studentAddress) {
    return publicClient.readContract({
        address: ACKNOWLEDGMENT_LOG_ADDRESS,
        abi: acknowledgmentLogAbi,
        functionName: "hasAcknowledged",
        args: [BigInt(announcementId), studentAddress],
    });
}

export async function getAcknowledgmentsForAnnouncement(announcementId) {
    const logs = await publicClient.getLogs({
        address: ACKNOWLEDGMENT_LOG_ADDRESS,
        event: parseAbiItem(
            "event Acknowledged(uint256 indexed announcementId, address indexed student, uint256 timestamp)"
        ),
        args: { announcementId: BigInt(announcementId) },
        fromBlock: 0n,
    });

    return logs.map(log => ({
        student:   log.args.student,
        timestamp: Number(log.args.timestamp),
    }));
}