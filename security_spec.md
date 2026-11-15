# Campus AI — Firestore Security Specification

## 1. Data Invariants
1. **Strict UID Ownership & Isolation**: All user profile documents (`/users/{userId}`) and all private subcollections (`/notes`, `/uploadedPdfs`, `/quizzes`, `/quizAttempts`, `/tutorMessages`, `/tasks`, `/activities`, `/studyProgress`) are readable and writable ONLY when `request.auth != null && request.auth.uid == userId`, and the document's internal `uid` field strictly matches `userId`.
2. **No Blanket Collection Reads**: Listing `/users` is strictly denied (`allow list: if false`). Listing any user subcollection enforces `resource.data.uid == request.auth.uid` on every matched document.
3. **Path Variable Hardening**: Every single-document `get`, `create`, `update`, and `delete` rule validates `isValidId(docId)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. **Volumetric Bounds & Type Safety**: Every string has an explicit `.size()` bound matching `firebase-blueprint.json`; every array (`tags`, `keyPoints`, `definitions`, `examQuestions`, `questions`, `markedForReview`) has a `.size() <= MAX` bound; every enum (`difficulty`, `sender`, `priority`, `category`, `type`) is checked against an allowlist.
5. **Immutable Audit Fields & Server Timestamps**: `uid` and `createdAt` cannot be modified after creation (`incoming().uid == existing().uid && incoming().createdAt == existing().createdAt`), and `createdAt`/`updatedAt` must equal `request.time`.
6. **Zero Shadow Fields**: Create operations require exact `keys().hasAll(...)` and `keys().hasOnly(...)`; update operations use action-scoped `incoming().diff(existing()).affectedKeys().hasOnly(...)` combined with `isValid[Entity](incoming())`.

## 2. The "Dirty Dozen" Adversarial Payloads
Every one of these 12 adversarial requests MUST receive `PERMISSION_DENIED`:
1. **Unauthenticated Profile Read**: Unauthenticated client attempts `get(/users/userA)`.
2. **Cross-Tenant Note Read**: Authenticated `userB` attempts `get(/users/userA/notes/note1)`.
3. **Cross-Tenant List Scraping**: Authenticated `userB` attempts `list(/users/userA/quizAttempts)` or `list(/users)`.
4. **UID Spoofing on Create**: Authenticated `userA` creates `/users/userA/notes/n1` with `{ "uid": "userB", ... }`.
5. **Shadow Field Injection on Profile**: Authenticated `userA` creates `/users/userA` with extra field `{ "isAdmin": true, "role": "superadmin" }`.
6. **Shadow Update Gap**: Authenticated `userA` updates `/users/userA/tasks/t1` to add ghost field `{ "hacked": true }`.
7. **Immutable UID Mutation**: Authenticated `userA` updates `/users/userA/notes/n1` changing `uid` from `"userA"` to `"userB"`.
8. **Client-Spoofed Timestamp**: Authenticated `userA` creates `/users/userA/notes/n1` with `createdAt: "1999-01-01T00:00:00Z"` instead of `serverTimestamp()` (`request.time`).
9. **ID Poisoning**: Authenticated `userA` creates `/users/userA/notes/../../evil$id` or a 300-character document ID.
10. **Denial-of-Wallet Oversized Payload**: Authenticated `userA` creates `/users/userA/tutorMessages/m1` with a 100KB `text` string (> 40,000 limit) or 50 tags (> 12 limit).
11. **Type Poisoning on Update**: Authenticated `userA` updates `/users/userA/tasks/t1` setting `completed: "yes"` (string instead of boolean) or `priority: "critical"` (invalid enum).
12. **Immutability Bypass on `createdAt`**: Authenticated `userA` updates `/users/userA/quizAttempts/a1` modifying `createdAt`.
