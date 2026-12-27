# Security Specification — ChatGPT Pro PK

## Data Invariants
1. A user profile can only be read by its owner or a verified admin (`saddeqlashar809@gmail.com` with `email_verified == true` or listed in `/admins/{uid}`).
2. Ordinary users cannot self-assign `role: "admin"`, `proAccess: true`, `unlimitedCredits: true`, positive credit increases, or `status: "active"` after suspension.
3. Conversations and their messages subcollection belong strictly to `userId`; message operations validate parent conversation ownership via `get()`.
4. Payment requests are always created with `status: "pending"`; only verified admins can transition a payment request to `approved` or `rejected`.
5. Payment screenshots are isolated inside `/payment_proofs/{requestId}` and readable only by the uploader or verified admins.
6. Special free Pro access records (`/special_access`), subscriptions (`/subscriptions`), plans (`/plans`), and model configs (`/app_config`) can only be written by verified admins.
7. Credit transaction ledgers (`/credit_transactions`) only allow owner-created negative usage debits (`amount < 0`); positive grants require verified admin privileges.

## Adversarial Test Payloads ("Dirty Dozen")
1. **Self-assigned Admin**: Regular user creates `/users/{uid}` with `role: "admin"` -> DENIED.
2. **Self-granted Pro**: Regular user updates `/users/{uid}` setting `proAccess: true, unlimitedCredits: true` -> DENIED.
3. **Credit Inflation**: Regular user updates `/users/{uid}` increasing `credits` from 50 to 9999 -> DENIED.
4. **Negative Credits**: Regular user updates `/users/{uid}` setting `credits: -10` -> DENIED.
5. **Auto-Approved Payment**: Regular user creates `/payment_requests/{id}` with `status: "approved"` -> DENIED.
6. **Payment Tampering**: Regular user updates `/payment_requests/{id}` setting `status: "approved"` -> DENIED.
7. **Other User's Proof**: User B attempts `get` on `/payment_proofs/{userARequestId}` -> DENIED.
8. **Shadow Field Injection**: Regular user creates `/conversations/{id}` with extra field `isAdmin: true` -> DENIED.
9. **ID Poisoning**: Attacker creates `/conversations/{1500_char_string}` -> DENIED by `isValidId()`.
10. **Cross-User Message Write**: User B creates `/conversations/{userAConv}/messages/{msgId}` -> DENIED by Master Gate `get()`.
11. **Self-Granted Special Access**: Regular user creates `/special_access/{id}` -> DENIED.
12. **Email Spoofing**: Unverified token matching admin email attempts admin write with `email_verified: false` -> DENIED.
