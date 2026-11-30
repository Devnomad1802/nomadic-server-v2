# NT — Nomadic Crew Host Integration — PHASE 0 AUDIT (read-only)

Status: **audit only. No code, data, config or branch changed.** Date: 2026-11-30.
Goal: two host categories (Independent + Nomadic Crew) with **minimal** change, max reuse.

## Repos / stacks
| Repo | Stack | Role here |
|---|---|---|
| nomadic-server-v2 | Express + Mongoose, passport-jwt | host model + APIs + validation |
| nomadic-admin-v2 | Vite + React + MUI + RTK | Add/Edit Host, host table |
| nomadic-client-v2-nextjs | Next App Router | host cards, Meet Our Hosts, `/hosts/[...slug]` profile |
| nomadic-host-v2 | Next | host dashboard permissions |

## Host model assessment (`models/hosts.js`)
| Concern | Evidence | Verdict |
|---|---|---|
| Host type / category | **none** (grep: no hostType/category/Crew anywhere) | **new additive field needed** |
| Status | `Status` enum `draft\|pending\|approved\|rejected`; `source` `admin\|onboarding` | reuse unchanged |
| Identity (public-safe) | isVerified, emailAddress, specialties, languages, reels[], gallery[], seoSlug, hostTitle/hostName, shortBio, brandingLogo | reuse — covers Crew profile |
| Commercial KYC | panNumber, gstNumber, bankName, bankAccounts[], docs panCard/gstCertificate/bankPassbook/businessLicense, aadhaarFront/Back (private S3) | **make conditional** for Crew |
| Financial | `commissionRate` (host + trip) | Crew: leave null; never apply payout model |

**createHost** (`controllers/hosts.js:95`) + required-field map (~57) + **mandatory documents** (L280-295: PAN, GST, Bank Passbook, Business License all required). **updateHost/updateHostPartial** enforce name/email/phone/bank/account/ifsc (L1069). These are the **validation gates to make conditional on hostType** — without weakening Independent.

## CRITICAL — experience assignment (financial safety)
`models/trips.js:60` → `host: ObjectId ref 'Host'` **is the commercial operator / payout beneficiary** (`trips.commissionRate`, payouts key off it). 
→ **A Crew member must NOT be set as `trip.host`** — that would trigger commission, payout, booking ownership and commercial permissions. 
**Proposal (needs approval before build):** add a separate, finance-free relation — `trips.crewHosts: [ObjectId ref 'Host']` (or a small `CrewAssignment` join) — used only for profile "Join me on my next journey" and operational coordination. Zero effect on existing booking/GST/invoice/payout logic.

## Minimal change set (proposed — nothing built)
1. **Server:** `Host.hostType` enum `["INDEPENDENT","NOMADIC_CREW"]`, **default `INDEPENDENT`** → every existing host keeps current behaviour with no migration (default applies; optional one-time backfill sets explicit value). Conditional validation: Crew path requires only name/slug/title/bio/location/photo/cover; commercial KYC + bank + docs **not required** for Crew profile creation (identity/safety verification stays available, gated separately for *operational assignment*, not profile publish).
2. **Experience link:** separate `crewHosts` relation (above) — approval-gated.
3. **Admin (`AddHost.jsx`, `HostsTable.jsx`, `hostsApi.js`):** host-type selector (segmented), conditional form sections (Independent = existing untouched; Crew = simplified), listing badge + `All / Independent / Nomadic Crew` filter. Classification change = admin-only, blocked if host has active listings/bookings/payouts.
4. **Client cards (`Host/HostListingCard.jsx`, `HostCards.jsx`, `HostHighlight.jsx`):** conditional label — subtle "Independent Host" vs premium "Nomadic Crew" badge (people/community icon, NOT a verification-style badge). Crew cards hide commercial stats (no "0 trips", no fabricated metrics).
5. **Meet Our Hosts:** lightweight host-type filter (reuse existing list; published-only).
6. **Crew profile:** reuse `/hosts/[...slug]/page.tsx` → conditionally render a Crew layout (sections A–H: cover/avatar/badge, bio, "what I bring", languages, gallery, intro video from existing reels, assigned upcoming experiences via `crewHosts`, Crew identity blurb) vs the Independent `HostPage`. **One route, one URL, no duplicate indexable profiles.**
7. **Host dashboard (nomadic-host-v2):** Crew = server-enforced restricted role — no experience creation / pricing / commission / payouts / other customers. Minimum compatibility only.
8. **Nomadic Connect:** host-agnostic already (prototype) — Crew appears via existing follow/reels/discovery; no new social/streaming.

## Financial impact
**None.** No change to booking, GST, invoice, payment gateway, revenue recognition or payout math. Crew carries no commissionRate and is never `trip.host`. A conflict (reusing operator relation for Crew) is **avoided by design** via the separate relation.

## Conditional validation matrix (summary)
| Field group | Independent | Nomadic Crew |
|---|---|---|
| name, slug, title, bio, location, photo, cover | required | required |
| email / phone | required | where applicable |
| PAN / GST / business licence / bank / commission | **required (unchanged)** | **not required** for profile publish |
| identity/safety verification | existing | available, gated at *operational assignment*, not publish |

## Migration / rollback
Additive `hostType` with default → **no destructive migration**; existing records read as INDEPENDENT. Rollback = drop the field / revert branches (no data loss). No production data touched in dev.

## Phase plan (each stops for review)
P1 backend field + conditional validation (+ crewHosts, approval-gated) · P2 admin forms/table · P3 client cards + Meet Our Hosts filter · P4 Crew public profile · P5 dashboard/Connect compatibility · P6 QA/regression · P7 review.

**STOP — Phase 0 audit complete. Awaiting approval** of: (a) `hostType` field + default, (b) conditional-validation matrix, (c) the **separate `crewHosts` experience relation** (so Crew never triggers payouts), before any Phase 1 code. No merge/deploy/prod-data changes.
