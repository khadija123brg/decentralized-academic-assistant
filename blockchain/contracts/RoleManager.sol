// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/AccessControl.sol";

contract RoleManager is AccessControl {

    bytes32 public constant PROFESSOR_ROLE =
        keccak256("PROFESSOR_ROLE");

    bytes32 public constant STUDENT_ROLE =
        keccak256("STUDENT_ROLE");

    mapping(address => string) private groups;

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    function assignProfessor(address user)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _grantRole(PROFESSOR_ROLE, user);
    }

    function assignStudent(address user)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _grantRole(STUDENT_ROLE, user);
    }

    function assignGroup(address user, string memory group)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        groups[user] = group;
    }

    function getGroup(address user)
        external
        view
        returns(string memory)
    {
        return groups[user];
    }
}