# Pashe Achi (পাশে আছি) — Security Specification & Red-Team Audit

## 1. Access Control Architecture (Two Portals, Zero Self-Elevation)

- **Portal A — সাধারণ ব্যবহারকারী (`resident`)**:
  - Authenticated via verified Google Sign-In.
  - `/users/{uid}.role` is permanently locked to `'resident'` in `firestore.rules`.
  - Can create own `/helpRequests/{requestId}`, view/edit/withdraw (`status: 'withdrawn'`) ONLY own active requests, attach optional EXIF-stripped photo under `helpRequests/{requestId}/{uid}/`, and optionally store private contact under `/helpRequests/{requestId}/privateContact/info`.
  - Can read ONLY `visibility == 'resident'` activity entries on own requests.
  - Has **ZERO access** to `/helpRequests/{requestId}/staffNotes/{noteId}`, other residents' requests, other residents' private contacts, or draft alerts.

- **Portal B — সরকারি / NGO সহায়তা দল (`response_team`)**:
  - Single shared portal for authorized Government and NGO response staff.
  - Membership lives exclusively in `/admins/{uid}` and is granted ONLY by trusted administrators (`canManageTeam == true` or bootstrap admin `groupstudy.hsc@gmail.com`).
  - Can view all help requests, optional photos, optional private contacts, and full activity history (including `visibility == 'staff'`).
  - Can triage requests (`verified`, `needs_info`, `dispatched`, `resolved`, `duplicate`), assign `assignedTeam`, update resident-visible `residentStatusNote`, and write private notes in `/helpRequests/{requestId}/staffNotes/{noteId}`.
  - Can save alert **drafts** (`status: 'draft'`).

- **Separate Alert-Publishing Capability (`canPublishOfficialAlert`)**:
  - Publishing public notices (`status: 'approved_live'`) is strictly separated from general `response_team` membership.
  - Enforced at the Firestore rules layer via `canPublishOfficialAlert()` AND the 3-checkbox human verification gate (`approvedByHuman && sourceVerified && areaAndTimeVerified && officerApproved && approvedByUid == request.auth.uid`).

## 2. The Dirty Dozen — Security Invariant & Attack Vectors

1. **Self-Elevation to Response Team (Profile Tampering)**: Resident attempts to write `/users/{uid}` with `role: 'response_team'` or `'admin'` -> **DENIED** (`data.role == 'resident'`).
2. **Unauthorized Team Registry Creation**: Resident or non-manager `response_team` member attempts `create` on `/admins/{uid}` -> **DENIED** (`canManageTeam()` required).
3. **Private Staff Notes Exfiltration**: Resident attempts `get` or `list` on `/helpRequests/{myReqId}/staffNotes` -> **DENIED** (`isResponseTeam()` strictly required).
4. **Staff-Only Activity Leakage**: Resident queries `/helpRequests/{myReqId}/activities` without `where('visibility', '==', 'resident')` -> **DENIED** (list rule requires `resource.data.visibility == 'resident'`).
5. **Cross-Resident Request Read**: Resident A attempts `get` or `list` on Resident B's `/helpRequests/{reqB}` -> **DENIED** (`submitterUid == request.auth.uid`).
6. **Private Contact Scraping**: Anyone attempts `list` on `/helpRequests/{reqId}/privateContact` -> **DENIED** (`allow list: if false`). Resident B attempts `get` on Resident A's `privateContact/info` -> **DENIED**.
7. **Unauthorized Official Notice Publication**: A `response_team` member with `canPublishOfficialAlert: false` attempts to set `/alerts/{id}` to `status: 'approved_live'` -> **DENIED** (`canPublishOfficialAlert()` required).
8. **Bypassing 3-Step Human Approval Gate**: Even an authorized publisher attempts to set `status: 'approved_live'` with `officerApproved: false` or spoofed `approvedByUid` -> **DENIED**.
9. **Terminal Request Mutation by Resident**: Resident attempts to edit or withdraw a request already in `resolved`, `duplicate`, or `withdrawn` status -> **DENIED** (only active states `new`, `needs_review`, `needs_info`, `verified` allow resident edit/withdraw).
10. **Resident Forging Staff Triage Fields**: Resident attempts to update `assignedTeam`, `residentStatusNote`, or set `status: 'dispatched'` on own request -> **DENIED** (affectedKeys strictly limited).
11. **Non-HTTPS or Malicious Photo URL Injection**: Resident attempts to store `javascript:` or oversized string in `photoUrl` -> **DENIED** (`matches('^https://.*')` and `<= 1024` chars).
12. **Storage Oversize / Non-Image Upload**: User attempts to upload executable or >2MB file to Firebase Storage `helpRequests/{requestId}/{uid}/{file}` -> **DENIED** in `storage.rules` (`contentType.matches('image/(jpeg|png|webp)') && size <= 2 * 1024 * 1024`).
