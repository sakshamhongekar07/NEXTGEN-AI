# NEXTGEN AI Security Specification

## 1. Access Control Matrix (RBAC & Ownership)
- **Default Posture**: Deny all reads and writes (`allow read, write: if false;`).
- **`/users/{userId}`**:
  - `read, create, update, delete`: Only when `isAuthenticated()` and `isOwner(userId)` (`request.auth.uid == userId`).
  - No public directory listing; user email/profile PII is never exposed to other users.
  - `uid` and `createdAt` are immutable on update.
- **`/users/{userId}/conversations/{conversationId}`**:
  - `read, create, update, delete`: Only when `isAuthenticated()` and `isOwner(userId)`.
  - `ownerId`, `id`, and `createdAt` are immutable on update and validated on create.
- **`/users/{userId}/conversations/{conversationId}/messages/{messageId}`**:
  - `read, create, update, delete`: Only when `isAuthenticated()` and `isOwner(userId)`.
  - `ownerId`, `id`, `conversationId`, and `createdAt` are immutable on update and validated on create.
- **API Keys & Secrets**:
  - Provider API keys (server `GEMINI_API_KEY`, server `OPENROUTER_API_KEY`, or user session-only BYOK keys) are NEVER stored in Firestore, URLs, or `localStorage`.

## 2. Schema Validation Rules
- Strict `keys().hasOnly(...)` and `keys().hasAll(...)` allowlisting on all documents.
- Strict type and bounded string/number/list checks (`title` <= 160 chars, `content` <= 100,000 chars, `attachments` <= 10 items, `messageCount` 0..2000).
- Enum validation on `theme` (`midnight`, `aurora`, `pure-light`, `lavender-light`), `provider` (`gemini`, `openrouter`), and `role` (`user`, `assistant`, `system`).

## 3. Malicious Attack Vectors Considered
1. Unauthenticated read/write of any collection -> Blocked by `isAuthenticated()`.
2. Cross-tenant access (`uid` != `userId`) -> Blocked by `isOwner(userId)`.
3. Privilege/ownership hijacking via `ownerId` or `uid` spoofing on create or update -> Blocked by ownership equality + immutability checks.
4. Arbitrary field injection or oversized payload DoS -> Blocked by `hasOnly`, string size caps, and attachment array size caps.
5. Storing raw API keys in Firestore -> No key fields permitted in schema; `hasOnly` rejects unexpected fields.
