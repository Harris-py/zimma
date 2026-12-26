// The contract between server, dashboard and phone app. Change it here first.
export type Role = 'person' | 'control' | 'ambulance' | 'hospital' | 'signals' | 'overseer';
export type Kind = 'fall' | 'crash' | 'hurt' | 'ill' | 'other_person';
export type Status = 'checking' | 'open' | 'assigned' | 'on_scene' | 'to_hospital' | 'closed' | 'false_alarm';
export type Blood = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown';
export type Need = 'trauma' | 'neurosurgery' | 'cardiac' | 'icu' | 'ventilator' | 'burns' | 'children' | 'maternity' | 'orthopaedic' | 'general';
export type Bed = 'er' | 'icu' | 'ventilator' | 'ot';
export type Public = 'can_be_asked' | 'call_first';          // the ONLY thing others ever see about a hospital's beds
export interface Point { lat: number; lng: number }

export interface Profile { name: string; phone: string; age?: number; blood: Blood; allergies: string[]; conditions: string[]; medicines: string[];
  notes: string; contacts: { name: string; phone: string }[]; myHospital?: { id?: string; name: string; phone: string }; share: boolean; checkedAt?: string;
  noneKnown?: ('allergies' | 'conditions' | 'medicines')[];                   // the person said "none". Empty list without this = not filled
  watch?: ('blood_thinner' | 'insulin' | 'heart_device' | 'pregnant')[]; hospitalFileNo?: string;
  support?: ('blind' | 'deaf' | 'no_speech' | 'wheelchair' | 'confused')[];   // how to help them. The person's own choice, never guessed
  bloodFrom?: 'self' | 'report'; relation?: string;                            // relation: set on a family member's card
  family?: Profile[] }                                                         // on the owner's own profile only, never sent to staff
export interface Media { id: string; kind: 'photo_back' | 'photo_front' | 'photo' | 'voice'; url: string; at: string; seconds?: number;
  by?: 'crew';                                                                 // a voice note spoken by the crew. Missing: the person's own
  heard?: { state: 'waiting' | 'done' | 'unclear' | 'failed'; text?: string; signs?: Sign[] } }   // control and assigned unit only. The computer's guess at a voice note, not a fact
// `said` is the part of the note it came from. Without `v` it is bad news: awake and breathing mean "no", bleeding means "yes". Only a crew note has `v`, and may be good news
export interface Sign { k: 'crash' | 'fire' | 'trapped' | 'electric' | 'awake' | 'breathing' | 'bleeding'; v?: 'yes' | 'no'; said: string }
export interface LogLine { at: string; text: string; who: string }
export interface Emergency { id: string; clientId?: string; code: string; kind: Kind; status: Status; at: string; sim: boolean; demo: boolean;
  lat: number; lng: number; accuracyM?: number; place?: { en: string; ur?: string }; locationAt: string; exact: boolean;  // exact=false: rounded to ~1 km for this viewer
  source: 'app' | 'sensor' | 'sms' | 'partner' | 'control' | 'sim'; note?: string; people: number; reports: number; suspect: boolean; needsHuman: boolean;
  checkUntil?: string; saysSafe?: { by: 'person' | 'family'; at: string };
  sensor?: { peakG: number; freeFallMs: number; spin: number; speedKmh?: number };
  unit?: { id: string; label: string; service: string; lat: number; lng: number; km: number; etaMin: number };
  hospital?: { id: string; name: string; confirmedBy: string }; requestId?: string; needs?: Need[]; linkedTo?: string;
  profile?: Profile; media: Media[]; log: LogLine[]; volunteers: number; partner?: { name: string; theirId: string };      // profile/media only for control, assigned unit, accepting hospital, and the person
  seen?: { controlAt?: string; unitAt?: string; hospitalAt?: string };
  answers?: Answers; ring?: { until: string; heardAt?: string; refused?: boolean }; locate?: { sentAt: string; sharedAt?: string };
  prompts?: Prompt[]; battery?: number; landmark?: string;                     // see FEATURES.md for who may see these
  injuries?: InjuryPhoto[]; bringTo?: BringTo; ready?: ReadyOffer[]; nextSignal?: Junction;               // injuries, bringTo: control, assigned unit, accepting hospital. The other two: control and assigned unit
  dangers?: ('crash' | 'fire' | 'trapped' | 'electric')[];                       // Control, asked and assigned unit, accepting hospital, the person
  times?: { seen?: string; accepted?: string; arrived?: string; hospitalYes?: string; handedOver?: string };
  offered?: boolean }                                                          // ambulance view: this unit was asked
export interface Unit { id: string; label: string; service: string; lat: number; lng: number; kind: 'ambulance' | 'motorbike' | 'transport'; partner?: string; onDuty: boolean; busy: boolean; emergencyId?: string; sim: boolean; seenAt: string }
export interface Hospital { id: string; name: string; lat: number; lng: number; services: Need[]; safetyNet: boolean; teams: string[]; partner?: string; status: Public; km?: number;
  byNeed?: Partial<Record<Need, Public>>; blood?: Partial<Record<OwnBlood['group'], Public>>; majorIncident?: boolean }  // blood: hospitals only. can_be_asked = "May have it". Never add numbers here
export interface OwnBeds { bed: Bed; total: number; occupied: number; held: number; reserve: number; usable: number; status: Public; updatedAt: string; down?: number; old?: boolean }
export interface OwnBlood { group: Exclude<Blood, 'unknown'>; bags: number; updatedAt: string }
export interface Referral { id: string; code: string; direction: 'in' | 'out'; from: string; fromKind: 'hospital' | 'ambulance'; emergencyId?: string;
  needs: Need[]; urgency: 1 | 2 | 3; age: 'child' | 'adult' | 'elderly'; blood?: Blood; note: string; reason: string; treatment: string; at: string;
  status: 'open' | 'accepted' | 'departed' | 'arrived' | 'escalated' | 'cancelled'; myReply?: 'pending' | 'accepted' | 'declined' | 'no_answer' | 'warned' | 'advised';
  gate?: 'stable' | 'no_treatment_here'; condition?: string; tests?: string; familyAgrees?: boolean; escort?: 'none' | 'nurse' | 'doctor'; answeredAt?: string; arrivedAt?: string; prep?: string[]; outcome?: string; // prep only for the accepting hospital
  goingTo?: string; confirmedBy?: string; etaMin?: number; targets?: { hospitalId: string; name: string; reply: string; reason?: string; advice?: { needs: Need[]; text?: string } }[];
  injuries?: InjuryPhoto[]; bringTo?: BringTo; policeCase?: boolean } // targets only for the sender
export interface Sms { id: string; at: string; direction: 'in' | 'out'; number: string; text: string; status: 'received' | 'queued' | 'sent' | 'failed' | 'not_configured'; emergencyId?: string }
export interface Sim { running: boolean; perMinute: number; speed: number; auto: boolean; created: number; active: number; closed: number }
export interface Stats { live: number; checking: number; waiting: number; onTheWay: number; atScene: number; toHospital: number; closedToday: number; falseAlarms: number;
  medianAcceptSec: number | null; medianHospitalSec: number | null; unitsFree: number; unitsBusy: number; needsHuman: number }
export interface Me { id: string; role: Role; label: string; unitId?: string; hospitalId?: string }
// An emergency of somebody who has this phone's number in their family contacts. Place and phone only if both have each other.
export interface Loved { id: string; code: string; kind: Emergency['kind']; status: 'open' | 'assigned' | 'on_scene' | 'to_hospital' | 'closed'; at: string; demo: boolean; name: string;
  unit?: { label: string; etaMin: number }; hospital?: string; phone?: string; place?: Emergency['place'] }
export interface State { family?: Loved[]; v: number; me: Me; now: string; demoMode: boolean; networkOn: boolean; emergencies: Emergency[]; units: Unit[]; hospitals: Hospital[];
  stats?: Stats; sim?: Sim; sms?: Sms[]; own?: { beds: OwnBeds[]; blood: OwnBlood[]; services: Need[]; dutyDoctor: string; roster: { team: Team; name: string; onDuty: boolean }[];
    rules?: OwnRule[]; kit?: Kit[]; flow?: Flow; onCall?: OnCall; disaster?: Disaster; reserveLimit?: number }; referrals?: Referral[];
  nearby?: Nearby[]; bloodRequests?: BloodRequest[]; signalRuns?: SignalRun[]; oversight?: Oversight }   // hospital, hospital, signals, overseer
export type Team = 'emergency' | 'surgery' | 'anaesthesia' | 'children' | 'heart' | 'brain';
export type Scope = 'emergencies' | 'units' | 'hospitals' | 'referrals' | 'signals';
export interface Connection { id: string; name: string; on: boolean; scopes: Scope[]; webhookUrl?: string; pullUrl?: string; keyHint: string; lastSeen?: string;
  in: number; out: number; waiting: number; failed: number }
export interface Message { id: string; at: string; direction: 'in' | 'out'; type: string; summary: string; status: 'ok' | 'waiting' | 'failed' | 'duplicate' | 'refused'; tries: number; error?: string }
export type YesNo = 'yes' | 'no' | 'unsure';
export interface Told { by: 'person' | 'control' | 'crew'; at: string }
// `by` and `at` belong to the newest answer. `from` says who gave each one and when. Older records do not have it
export interface Answers extends Told { awake?: YesNo; breathing?: YesNo; bleeding?: YesNo; from?: Partial<Record<'awake' | 'breathing' | 'bleeding', Told>> }
export type Card = 'safe_to_talk' | 'see_ambulance' | 'someone_with_you' | 'inside_building' | 'meet_at_road';
export interface Prompt { id: string; card: Card; at: string; answer?: 'yes' | 'no'; answeredAt?: string }
// Round 3. "old": not touched for 2 hours, so others see Call first.
export interface Nearby { id: string; code: string; kind: Kind; status: Status; lat: number; lng: number; place?: { en: string; ur?: string }; km: number; etaMin?: number; needs?: Need[]; sim: boolean; ready: boolean; readyUntil?: string }  // always rounded
export interface InjuryPhoto { id: string; kind: 'injury'; url: string; at: string; bodyPart?: string }   // sent by the crew. An asked hospital finds its photos in Referral.injuries
export interface ReadyOffer { hospitalId: string; name: string; until: string }
export interface OwnRule { need: Need; take: 'yes' | 'call_first' | 'not_now'; keep: number; until?: string; reason?: string; by: string; updatedAt: string; old: boolean }
export type KitItem = 'ct' | 'mri' | 'xray' | 'ultrasound' | 'cath_lab' | 'lab_24h' | 'blood_bank' | 'burns_unit' | 'neonatal' | 'dialysis' | 'oxygen';
export interface Kit { item: KitItem; state: 'working' | 'down' | 'none'; updatedAt: string; old: boolean }
export interface Flow { inEr: number; waiting: number; waitingIcu: number; arrivedToday: number; sentToday: number; longestWaitMin?: number; updatedAt: string; old: boolean }
export type Spot = 'resus' | 'minor_theatre' | 'theatre' | 'surgical' | 'medical' | 'ortho' | 'neuro' | 'labour' | 'children';
export interface BringTo { spot: Spot; gate?: string }
export interface Shift { shift: 'morning' | 'evening' | 'night'; dms: string; cmo: string[]; unitMedical: string; unitSurgical: string; since: string }
export interface OnCall extends Shift { previous?: Shift }
export interface Casualty { id: string; severity: 'red' | 'yellow' | 'green' | 'dead'; area: Spot; police: boolean; handedOver: boolean; at: string }   // never a name
export interface Disaster { since: string; confirmedBy: string; reason: string; casualties: Casualty[] }
export interface Slip { code: string; age: Referral['age']; blood?: Blood; allergies: string[]; allergiesNoneKnown: boolean; treatment: string; at: string; text: string }   // empty list and not noneKnown = NOT FILLED
export interface Route { line: [number, number][]; km: number; min: number; source: 'osrm' | 'straight'; traffic: false; at: string }
export interface Junction { id: string; name?: string; lat: number; lng: number; etaSec: number; state: 'normal' | 'asked' | 'clearing' | 'passed' }
export interface SignalRun { emergencyId: string; unit: { id: string; label: string; service: string; lat: number; lng: number }; leg: 'to_patient' | 'to_hospital'; route: Route; junctions: Junction[] }
export interface BloodRequest { id: string; code: string; direction: 'in' | 'out'; from: string; group: OwnBlood['group']; component: 'red_cells' | 'plasma' | 'platelets'; bags: number; left: number;
  neededBy: string; urgency: 1 | 2 | 3; state: 'open' | 'promised' | 'sent' | 'received' | 'cancelled'; at: string; sim: boolean;
  mine?: { reply: 'pending' | 'yes' | 'no'; bags?: number; step?: 'promised' | 'sent' | 'received' };                                                // the hospital that was asked
  targets?: { id: string; name: string; reply: 'pending' | 'yes' | 'no' | 'phone'; bags?: number; step?: 'promised' | 'sent' | 'received'; reason?: string }[] } // the asking hospital only. phone: not on Zimma, ring them
export interface Totals { requests: number | null; medianYesSec: number | null; unanswered: number | null; nearestFirstPct: number | null; simulated: number | null;   // null: fewer than 5
  byHospital: { id: string; name: string; asked: number; yes: number; no: number; advised: number; noAnswer: number; medianYesSec: number | null; reasons: { reason: string; count: number }[] }[];
  byService: { need: Need; requests: number; medianYesSec: number | null; unanswered: number }[] }
export interface Oversight { day: Totals; week: Totals; reserveLimit: number }
