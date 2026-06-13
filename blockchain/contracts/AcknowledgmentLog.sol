// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./RoleManager.sol";
import "./AnnouncementLog.sol";

contract AcknowledgmentLog {

    RoleManager     public roleManager;
    AnnouncementLog public announcementLog;

    // announcementId => student => acknowledged
    mapping(uint256 => mapping(address => bool)) public acknowledgments;

    event Acknowledged(
        uint256 indexed announcementId,
        address indexed student,
        uint256 timestamp
    );

    constructor(address roleManagerAddress, address announcementLogAddress) {
        roleManager     = RoleManager(roleManagerAddress);
        announcementLog = AnnouncementLog(announcementLogAddress);
    }

    modifier onlyStudent() {
        require(
            roleManager.hasRole(roleManager.STUDENT_ROLE(), msg.sender),
            "Not a student"
        );
        _;
    }

    function acknowledge(uint256 announcementId) external onlyStudent {

        // Vérifie que l'annonce existe
        require(
            announcementId > 0 &&
            announcementId <= announcementLog.counter(),
            "Invalid announcement"
        );

        // CORRECTION : utilise getAnnouncement() au lieu du mapping public
        // pour éviter le StackOverflow EVM dû au décodage du tuple en mémoire
        AnnouncementLog.Announcement memory ann =
            announcementLog.getAnnouncement(announcementId);

        string memory studentGroup = roleManager.getGroup(msg.sender);

        require(
            keccak256(bytes(ann.targetGroup)) == keccak256(bytes("all")) ||
            keccak256(bytes(ann.targetGroup)) == keccak256(bytes(studentGroup)),
            "Announcement not for your group"
        );

        require(
            !acknowledgments[announcementId][msg.sender],
            "Already acknowledged"
        );

        acknowledgments[announcementId][msg.sender] = true;

        emit Acknowledged(
            announcementId,
            msg.sender,
            block.timestamp
        );
    }

    function hasAcknowledged(uint256 announcementId, address student)
        external
        view
        returns (bool)
    {
        return acknowledgments[announcementId][student];
    }
}
