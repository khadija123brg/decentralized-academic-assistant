// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./RoleManager.sol";

contract AnnouncementLog {

    struct Announcement {
        uint256 id;
        string contentHash;
        string category;
        string targetGroup;
        uint256 timestamp;
        address publisher;
    }

    uint256 public counter;

    mapping(uint256 => Announcement) public announcements;

    RoleManager public roleManager;

    event AnnouncementPublished(
        uint256 indexed id,
        address indexed publisher,
        string category,
        string targetGroup,
        uint256 timestamp
    );

    constructor(address roleManagerAddress) {
        roleManager = RoleManager(roleManagerAddress);
    }

    modifier onlyProfessor() {
        require(
            roleManager.hasRole(roleManager.PROFESSOR_ROLE(), msg.sender),
            "Not professor"
        );
        _;
    }

    function publish(
        string memory contentHash,
        string memory category,
        string memory targetGroup
    ) external onlyProfessor {
        counter++;

        announcements[counter] = Announcement(
            counter,
            contentHash,
            category,
            targetGroup,
            block.timestamp,
            msg.sender
        );

        emit AnnouncementPublished(
            counter,
            msg.sender,
            category,
            targetGroup,
            block.timestamp
        );
    }

    function verify(
        uint256 id,
        string memory hash
    ) external view returns (bool) {
        return keccak256(bytes(announcements[id].contentHash))
            == keccak256(bytes(hash));
    }

    function getAnnouncement(uint256 id)
        external
        view
        returns (Announcement memory)
    {
        return announcements[id];
    }
}
