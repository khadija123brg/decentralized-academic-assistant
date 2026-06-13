import { expect } from "chai";
import { ethers } from "hardhat";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import {
    RoleManager,
    AnnouncementLog,
    DocumentRegistry,
    AcknowledgmentLog,
} from "../typechain-types";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function sha256Hex(content: string): string {
    const { createHash } = require("crypto");
    return createHash("sha256").update(content).digest("hex");
}

// ─────────────────────────────────────────────────────────────────────────────
describe("Decentralized Academic Assistant — Full Test Suite", function () {

    let admin      : HardhatEthersSigner;
    let professor  : HardhatEthersSigner;
    let studentMF1 : HardhatEthersSigner;
    let studentMF2 : HardhatEthersSigner;
    let stranger   : HardhatEthersSigner;

    let roleManager      : RoleManager;
    let announcementLog  : AnnouncementLog;
    let documentRegistry : DocumentRegistry;
    let acknowledgmentLog: AcknowledgmentLog;

    before(async () => {
        [admin, professor, studentMF1, studentMF2, stranger] =
            await ethers.getSigners();
    });

    beforeEach(async () => {
        // Deploy fresh contracts before each test
        const RM  = await ethers.getContractFactory("RoleManager");
        roleManager = await RM.deploy();
        await roleManager.waitForDeployment();

        const AL  = await ethers.getContractFactory("AnnouncementLog");
        announcementLog = await AL.deploy(await roleManager.getAddress());
        await announcementLog.waitForDeployment();

        const DR  = await ethers.getContractFactory("DocumentRegistry");
        documentRegistry = await DR.deploy(await roleManager.getAddress());
        await documentRegistry.waitForDeployment();

        const ACK = await ethers.getContractFactory("AcknowledgmentLog");
        acknowledgmentLog = await ACK.deploy(
            await roleManager.getAddress(),
            await announcementLog.getAddress()
        );
        await acknowledgmentLog.waitForDeployment();

        // Setup roles
        await roleManager.assignProfessor(professor.address);
        await roleManager.assignStudent(studentMF1.address);
        await roleManager.assignStudent(studentMF2.address);
        await roleManager.assignGroup(studentMF1.address, "MF1");
        await roleManager.assignGroup(studentMF2.address, "MF2");
    });

    // ─────────────────────────────────────────────────────────────────────────
    describe("RoleManager", () => {

        it("deployer has DEFAULT_ADMIN_ROLE", async () => {
            const adminRole = await roleManager.DEFAULT_ADMIN_ROLE();
            expect(await roleManager.hasRole(adminRole, admin.address)).to.be.true;
        });

        it("professor is assigned PROFESSOR_ROLE", async () => {
            const role = await roleManager.PROFESSOR_ROLE();
            expect(await roleManager.hasRole(role, professor.address)).to.be.true;
        });

        it("studentMF1 has STUDENT_ROLE and group MF1", async () => {
            const role = await roleManager.STUDENT_ROLE();
            expect(await roleManager.hasRole(role, studentMF1.address)).to.be.true;
            expect(await roleManager.getGroup(studentMF1.address)).to.equal("MF1");
        });

        it("non-admin cannot assign roles", async () => {
            await expect(
                roleManager.connect(stranger).assignProfessor(stranger.address)
            ).to.be.reverted;
        });

    });

    // ─────────────────────────────────────────────────────────────────────────
    describe("AnnouncementLog — publish()", () => {

        it("✅ professor can publish an announcement", async () => {
            const content = "Exam on Monday at 9am";
            const hash    = sha256Hex(content);

            await expect(
                announcementLog.connect(professor).publish(hash, "EXAM", "all")
            )
                .to.emit(announcementLog, "AnnouncementPublished")
                .withArgs(1n, professor.address, "EXAM", "all", (v: bigint) => v > 0n);

            expect(await announcementLog.counter()).to.equal(1n);
        });

        it("✅ counter increments on each publish", async () => {
            const h = sha256Hex("content");
            await announcementLog.connect(professor).publish(h, "INFO", "all");
            await announcementLog.connect(professor).publish(h, "INFO", "MF1");
            expect(await announcementLog.counter()).to.equal(2n);
        });

        it("❌ student cannot publish", async () => {
            await expect(
                announcementLog.connect(studentMF1).publish(
                    sha256Hex("x"), "INFO", "all"
                )
            ).to.be.revertedWith("Not professor");
        });

        it("❌ stranger cannot publish", async () => {
            await expect(
                announcementLog.connect(stranger).publish(
                    sha256Hex("x"), "INFO", "all"
                )
            ).to.be.revertedWith("Not professor");
        });

    });

    // ─────────────────────────────────────────────────────────────────────────
    describe("AnnouncementLog — verify()", () => {

        let announcementId: bigint;
        const content = "Homework due Friday";
        const hash    = sha256Hex(content);

        beforeEach(async () => {
            await announcementLog.connect(professor).publish(hash, "HW", "all");
            announcementId = await announcementLog.counter();
        });

        it("✅ verify returns true for correct hash", async () => {
            expect(
                await announcementLog.verify(announcementId, hash)
            ).to.be.true;
        });

        it("❌ verify returns false for tampered hash", async () => {
            const tamperedHash = sha256Hex("Different content");
            expect(
                await announcementLog.verify(announcementId, tamperedHash)
            ).to.be.false;
        });

    });

    // ─────────────────────────────────────────────────────────────────────────
    describe("DocumentRegistry", () => {

        const fileName = "exercises_week3.pdf";
        const fileContent = "binary content of the file";
        const fileHash    = sha256Hex(fileContent);

        it("✅ professor can register a document", async () => {
            await expect(
                documentRegistry.connect(professor).register(fileHash, fileName, "MF1")
            )
                .to.emit(documentRegistry, "DocumentRegistered")
                .withArgs(1n, professor.address, fileName, "MF1");

            expect(await documentRegistry.counter()).to.equal(1n);
        });

        it("✅ verifyDocument returns true for correct hash", async () => {
            await documentRegistry.connect(professor).register(fileHash, fileName, "all");
            expect(
                await documentRegistry.verifyDocument(1n, fileHash)
            ).to.be.true;
        });

        it("❌ verifyDocument returns false for tampered file", async () => {
            await documentRegistry.connect(professor).register(fileHash, fileName, "all");
            const tampered = sha256Hex("modified file content");
            expect(
                await documentRegistry.verifyDocument(1n, tampered)
            ).to.be.false;
        });

        it("❌ student cannot register a document", async () => {
            await expect(
                documentRegistry.connect(studentMF1).register(fileHash, fileName, "all")
            ).to.be.revertedWith("Not professor");
        });

        it("❌ stranger cannot register a document", async () => {
            await expect(
                documentRegistry.connect(stranger).register(fileHash, fileName, "all")
            ).to.be.revertedWith("Not professor");
        });

    });

    // ─────────────────────────────────────────────────────────────────────────
    describe("AcknowledgmentLog", () => {

        let idAll : bigint;
        let idMF1 : bigint;
        let idMF2 : bigint;

        beforeEach(async () => {
            const h = sha256Hex("announcement content");
            await announcementLog.connect(professor).publish(h, "INFO", "all");
            idAll = await announcementLog.counter();

            await announcementLog.connect(professor).publish(h, "INFO", "MF1");
            idMF1 = await announcementLog.counter();

            await announcementLog.connect(professor).publish(h, "INFO", "MF2");
            idMF2 = await announcementLog.counter();
        });

        it("✅ student can acknowledge an 'all' announcement", async () => {
            await expect(
                acknowledgmentLog.connect(studentMF1).acknowledge(idAll)
            )
                .to.emit(acknowledgmentLog, "Acknowledged")
                .withArgs(idAll, studentMF1.address, (v: bigint) => v > 0n);

            expect(
                await acknowledgmentLog.hasAcknowledged(idAll, studentMF1.address)
            ).to.be.true;
        });

        it("✅ MF1 student can acknowledge an MF1 announcement", async () => {
            await expect(
                acknowledgmentLog.connect(studentMF1).acknowledge(idMF1)
            ).to.emit(acknowledgmentLog, "Acknowledged");
        });

        it("❌ MF2 student cannot acknowledge an MF1 announcement", async () => {
            await expect(
                acknowledgmentLog.connect(studentMF2).acknowledge(idMF1)
            ).to.be.revertedWith("Announcement not for your group");
        });

        it("❌ MF1 student cannot acknowledge an MF2 announcement", async () => {
            await expect(
                acknowledgmentLog.connect(studentMF1).acknowledge(idMF2)
            ).to.be.revertedWith("Announcement not for your group");
        });

        it("❌ professor cannot acknowledge", async () => {
            await expect(
                acknowledgmentLog.connect(professor).acknowledge(idAll)
            ).to.be.revertedWith("Not a student");
        });

        it("❌ student cannot acknowledge the same announcement twice", async () => {
            await acknowledgmentLog.connect(studentMF1).acknowledge(idAll);
            await expect(
                acknowledgmentLog.connect(studentMF1).acknowledge(idAll)
            ).to.be.revertedWith("Already acknowledged");
        });

        it("❌ cannot acknowledge a non-existent announcement", async () => {
            await expect(
                acknowledgmentLog.connect(studentMF1).acknowledge(999n)
            ).to.be.revertedWith("Invalid announcement");
        });

        it("hasAcknowledged returns false before acknowledgment", async () => {
            expect(
                await acknowledgmentLog.hasAcknowledged(idAll, studentMF1.address)
            ).to.be.false;
        });

    });

});
