// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./RoleManager.sol";

contract DocumentRegistry {

    struct Document {
        string fileHash;
        string fileName;
        string targetGroup;
        uint256 timestamp;
        address uploader;
    }

    mapping(uint256 => Document) public documents;
    uint256 public counter;

    RoleManager public roleManager;

    event DocumentRegistered(
        uint256 indexed id,
        address indexed uploader,
        string fileName,
        string targetGroup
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

    function register(
        string memory fileHash,
        string memory fileName,
        string memory targetGroup
    ) external onlyProfessor {
        counter++;
        documents[counter] = Document(
            fileHash,
            fileName,
            targetGroup,
            block.timestamp,
            msg.sender
        );
        emit DocumentRegistered(counter, msg.sender, fileName, targetGroup);
    }

    function verifyDocument(
        uint256 id,
        string memory hash
    ) external view returns (bool) {
        return keccak256(bytes(documents[id].fileHash))
            == keccak256(bytes(hash));
    }

    function getDocument(uint256 id)
        external
        view
        returns (Document memory)
    {
        return documents[id];
    }
}
