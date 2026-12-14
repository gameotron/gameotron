"use strict";
/**
 * Binary detection for file commits.
 *
 * Pure helpers (no imports) so they stay unit-testable without a GitHub client.
 * Rationale: binaries must never pass through a UTF-8 round trip — decoding a
 * PNG as 'utf8' replaces invalid bytes with U+FFFD and GitHub then stores a
 * corrupted text file.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.isBinaryPath = isBinaryPath;
exports.looksBinary = looksBinary;
exports.shouldCommitAsBinary = shouldCommitAsBinary;
const BINARY_EXTENSIONS = new Set([
    // images
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'tif', 'tiff', 'avif',
    // documents / archives
    'pdf', 'zip', 'gz', 'tgz',
    // audio / video
    'mp3', 'ogg', 'wav', 'm4a', 'mp4', 'webm',
    // fonts
    'woff', 'woff2', 'ttf', 'otf', 'eot',
]);
/** True when the path ends in a well-known binary extension. */
function isBinaryPath(filePath) {
    const clean = filePath.split(/[?#]/)[0];
    const dot = clean.lastIndexOf('.');
    if (dot < 0)
        return false;
    return BINARY_EXTENSIONS.has(clean.slice(dot + 1).toLowerCase());
}
/**
 * True when the buffer cannot be valid UTF-8 text (a NUL byte or a failed
 * decode/re-encode round trip). Empty buffers are treated as text.
 */
function looksBinary(buffer) {
    if (buffer.length === 0)
        return false;
    const probe = Math.min(buffer.length, 8192);
    for (let i = 0; i < probe; i++) {
        if (buffer[i] === 0)
            return true;
    }
    return !Buffer.from(buffer.toString('utf8'), 'utf8').equals(buffer);
}
/** Commit as binary when the extension says so or the bytes are not valid UTF-8. */
function shouldCommitAsBinary(filePath, buffer) {
    return isBinaryPath(filePath) || looksBinary(buffer);
}
//# sourceMappingURL=binary.js.map