/**
 * Binary detection for file commits.
 *
 * Pure helpers (no imports) so they stay unit-testable without a GitHub client.
 * Rationale: binaries must never pass through a UTF-8 round trip — decoding a
 * PNG as 'utf8' replaces invalid bytes with U+FFFD and GitHub then stores a
 * corrupted text file.
 */
/** True when the path ends in a well-known binary extension. */
export declare function isBinaryPath(filePath: string): boolean;
/**
 * True when the buffer cannot be valid UTF-8 text (a NUL byte or a failed
 * decode/re-encode round trip). Empty buffers are treated as text.
 */
export declare function looksBinary(buffer: Buffer): boolean;
/** Commit as binary when the extension says so or the bytes are not valid UTF-8. */
export declare function shouldCommitAsBinary(filePath: string, buffer: Buffer): boolean;
//# sourceMappingURL=binary.d.ts.map