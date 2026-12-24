# How Zimma is built

## The stack
| Part | We use | Why |
|---|---|---|
| Phone app | Expo (React Native, TypeScript) | One code base for Android and iPhone, with sensors, camera and location |
| Dashboards | React, Vite, MapLibre | Quick to load. Real Lahore map and 3D buildings with no map key |
| Map | OpenStreetMap data through OpenFreeMap | Free, and hospital places are real |
| Server | Node 22, Fastify, TypeScript | Same language everywhere, small and fast |
| Database | Postgres. On a laptop: PGlite, which is Postgres inside the server | Nothing to install for the demo. The same SQL runs on a hosted Postgres |
| Live updates | Server-Sent Events (SSE) | One-way "something changed" messages. Simpler than WebSockets, and browsers reconnect by themselves |
| SMS | A spare Android phone with our own SIM, running SMS Gateway for Android | Our own number can send and receive with no SMS company |

```mermaid
flowchart LR
  P[Phone app] -->|internet| S[Zimma server]
  P -. no internet: SMS .-> G[Android phone with our SIM]
  G <-->|same Wi-Fi| S
  X[Partner apps] -->|connector| S
  S <--> D[(Postgres)]
  S -->|live| C[Control room]
  S -->|live| A[Ambulances]
  S -->|live| H[Hospitals]
```

## One emergency, step by step
1. The phone detects a fall, or someone holds Help.
2. The **server** starts the countdown, so a phone that breaks can't stop help.
3. No answer: the emergency opens and the 3 nearest free ambulances are asked.
4. The first yes wins. The database locks that record, so two ambulances can never both be told "yours".
5. The crew asks 1 to 5 hospitals. Again, the first yes wins, and that hospital's bed is held in the same step.
6. Photos and voice arrive separately and never delay any of this.

## How devices talk
- Phone to server: normal web requests. Each emergency has an ID made on the phone, so sending it five times creates one emergency.
- Server to screens: a tiny "changed" message. The screen then fetches only what it is allowed to see.
- Every screen also checks every 10 seconds, in case a message was missed.

## SMS with our own number
**Sending help with no internet:** the phone opens the SMS app with the kind, place and time already written. The person presses send. iPhone never lets an app send an SMS silently.

**Receiving:** the gateway phone gets the SMS and passes it to our server, which checks its signature, reads the place and opens the same kind of emergency.

**Replying:** the server asks the gateway phone to send "We got your request".

Limits: one SIM is fine for a demo, not for a city. SMS can be late, and an SMS may cost money. A real service needs a short code from the mobile networks, or 1122's own number. The server refuses to text 1122, 15 or any other real emergency number.

## Many people at once
| Stage | Setup |
|---|---|
| Hackathon | One server on a laptop |
| First hospital or city | One small server and hosted Postgres with daily backups and a connection pool |
| Several cities | Several servers, Postgres with PostGIS and a standby copy, **Redis** and file storage for photos |

**Why there is no Redis yet.** Redis helps when several servers must share live messages, limits and fast-changing ambulance positions. With one server it adds one more thing that can break. The live-message code sits behind one small file, so Redis can be added there.

**Never cache** who accepted a patient, or bed holds. Those always come from the database.
