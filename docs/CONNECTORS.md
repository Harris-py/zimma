# Zimma connectors

**"Keep your app. Connect it to Zimma."**

An emergency app, ambulance service or hospital doesn't have to replace anything. We give it a connector, and it shares only what's needed for one emergency.

**Status: it works both ways with our own pretend partner. No real organisation has joined, and we haven't contacted any of them.**

## Two directions

| Direction | Example |
|---|---|
| **They send to us** | Another app detects an accident and sends it to Zimma |
| **We send to them** | Zimma sends an emergency to an ambulance service's own screen, and its answer comes back |

## Who could connect

| Organisation | They give us | We give them |
|---|---|---|
| [Punjab Safe Cities app](https://play.google.com/store/apps/details?id=com.psca.ppic3.publicsafety&hl=en) | Emergencies its users choose to share | Which ambulance and hospital accepted |
| [Rescue 1122](https://play.google.com/store/apps/details?id=com.hoboetech.rescue.consumer&hl=en) | Unit status: free, going, arrived | New emergencies and hospital answers |
| Edhi, Chhipa and other ambulances | Accept or decline | Nearby emergencies |
| Hospitals | Can be asked, call first, yes or no | Early warning about a patient |
| [KP referral portal](https://play.google.com/store/apps/details?id=com.techtrack.referral) | Hospital transfer requests | Matching ambulance and hospital |
| [Virtual Blood Bank](https://vbb.psca.gop.pk) | Whether a request was accepted | A blood request |
| Ride, delivery and car companies | An accident report, with the user's permission | Status for that user |

We found no public technical connection for these systems, so each one needs an agreement.

## Three ways to connect

1. **Web page:** open our dashboard. Nothing to build.
2. **Connector:** their system and ours exchange short messages.
3. **SMS:** a backup when the internet is weak. It carries only an area, time and link.

## The connector, for developers

### They send an emergency

`POST /v1/emergencies`

```json
{
  "external_id": "partner-8841",
  "kind": "accident",
  "lat": 31.5204,
  "lng": 74.3587,
  "accuracy_m": 20,
  "happened_at": "2026-12-23T14:31:00+05:00",
  "consent": true
}
```

Reply: `{ "zimma_id": "...", "code": "...", "status": "open" }`

### We tell them what changed

We call the web address they registered:

```json
{
  "event_id": "evt-102",
  "emergency_id": "...",
  "type": "unit.accepted",
  "at": "2026-12-23T14:32:10+05:00",
  "service": "Demo Ambulance"
}
```

Event types: `emergency.opened`, `unit.accepted`, `unit.arrived`, `hospital.accepted`, `patient.arrived`, `emergency.closed`.

### They answer

`POST /v1/emergencies/{id}/respond` with `unit_external_id`, `yes` (true or false) and `at`. Then `POST /v1/emergencies/{id}/status` with `arrived` or `done`. Only the first ambulance to accept gets the patient.

## Safety rules

- **Each partner has its own secret key.** We can switch one off without affecting the others.
- **Every message is signed**, so nobody can fake one.
- **Sending twice is safe.** The same `external_id` never creates two emergencies.
- **Partners see only what they need.** Bed numbers, reserves and other hospitals' refusals are never sent.
- **Medical details go only** to the ambulance and hospital that accepted.
- **The person must agree** before another app shares their emergency.
- **If a connector stops working,** the control room sees a warning and phones instead.

Later, we can also support [CAP](https://docs.oasis-open.org/emergency/cap/v1.2/CAP-v1.2-os.html), an open format for emergency alerts.

## What we build for the hackathon

1. The "send an emergency" address.
2. The update messages.
3. A small page called **"Demo Partner App"** that uses both.

**Demo moment:** press the button in the Demo Partner App, and the hotspot appears in Zimma. Accept it in Zimma, and the partner app shows the ambulance.

Don't use a real organisation's name or logo in the demo.

## What to say to partners

> "Keep your app and your control room. Send us one emergency, and we'll tell you which ambulance and hospital accepted it."

Ask each partner for three things: **one contact person, a test system and a 30-day trial**.
