import crypto from "crypto";

export function generateHash(content) {

    return crypto
        .createHash("sha256")
        .update(content)
        .digest("hex");
}