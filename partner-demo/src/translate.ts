// The only file that knows both vocabularies: Demo Dispatch's (job_no, complaint, grid_lat...) and Zimma's (shared/CONNECT.md).

export type JobState = 'NEW' | 'ASSIGNED' | 'ON SCENE' | 'DONE';
export type VehicleState = 'FREE' | 'DRIVING' | 'AT JOB';
export type ZimmaKind = 'fall' | 'crash' | 'hurt' | 'ill' | 'other_person';

export interface Job {
  job_no: string; ext_ref: string; origin: 'DESK' | 'ZIMMA'; complaint: string; place_name: string;
  grid_lat: number; grid_lon: number; grid_exact: number; casualties: number; remarks: string; job_state: JobState;
  vehicle_code: string | null; opened_at: string; zimma_id: string | null; zimma_code: string | null;
  zimma_note: string; taken: number; last_seq: number; share: number; patient_info: string; sim: number;
}
export interface Vehicle { vehicle_code: string; grid_lat: number; grid_lon: number; vehicle_state: VehicleState; job_no: string | null; pos_at: string }

export interface Change {
  seq: number; type: string; at: string;
  data: {
    zimma_id?: string; external_id?: string; code?: string; kind?: string; status?: string; lat?: number; lng?: number;
    exact?: boolean; people?: number; sim?: boolean;
    unit?: { external_id?: string; label: string; service: string; lat: number; lng: number; eta_min: number };
    hospital?: { id: string; name: string };
    patient?: { blood?: string; allergies?: string[]; allergies_state?: 'none_known' | 'not_filled' };
  };
}

const COMPLAINTS: Record<ZimmaKind, string> = {
  fall: 'FALL', crash: 'ROAD CRASH', hurt: 'INJURY', ill: 'SICK PERSON', other_person: 'OTHER PERSON NEEDS HELP',
};
export const COMPLAINT_LIST = Object.values(COMPLAINTS);
export const toComplaint = (kind: string | undefined): string => COMPLAINTS[kind as ZimmaKind] ?? 'UNSPECIFIED';
export const toKind = (complaint: string): ZimmaKind =>
  (Object.keys(COMPLAINTS) as ZimmaKind[]).find(k => COMPLAINTS[k] === complaint) ?? 'other_person';

export function toJobState(status: string | undefined): JobState {
  if (status === 'assigned') return 'ASSIGNED';
  if (status === 'on_scene' || status === 'to_hospital') return 'ON SCENE';
  if (status === 'closed' || status === 'false_alarm') return 'DONE';
  return 'NEW';
}

// ---- ours -> theirs
export const emergencyBody = (j: Job) => ({
  external_id: j.ext_ref, kind: toKind(j.complaint), lat: j.grid_lat, lng: j.grid_lon,
  happened_at: j.opened_at, note: [j.place_name, j.remarks].filter(Boolean).join('. '), people: j.casualties, consent: true,
});
export const unitBody = (v: Vehicle) => ({
  label: `Demo Dispatch ${v.vehicle_code}`, kind: 'ambulance', lat: v.grid_lat, lng: v.grid_lon,
  state: v.vehicle_state === 'FREE' ? 'free' : 'busy', at: v.pos_at,
});
export const respondBody = (vehicle_code: string, at: string) => ({ unit_external_id: vehicle_code, yes: true, at });
export const arrivedBody = (vehicle_code: string, at: string) => ({ unit_external_id: vehicle_code, status: 'arrived', at });

export const doneBody = (vehicle_code: string, at: string) => ({ unit_external_id: vehicle_code, status: 'done', at });

// ---- theirs -> ours
/** Present only after our unit is accepted, and only if the person chose to share. */
export function patientFromChange(c: Change): string | undefined {
  const p = c.data.patient;
  if (!p) return undefined;
  return [p.blood && `Blood ${p.blood}`, p.allergies && `Allergies: ${p.allergies.join(', ') || (p.allergies_state === 'none_known' ? 'none known' : 'NOT FILLED IN. Ask.')}`].filter(Boolean).join('. ');
}
export function jobFieldsFromChange(c: Change) {
  const d = c.data;
  return {
    complaint: d.kind ? toComplaint(d.kind) : undefined,
    grid_lat: typeof d.lat === 'number' ? d.lat : undefined,
    grid_lon: typeof d.lng === 'number' ? d.lng : undefined,
    grid_exact: typeof d.exact === 'boolean' ? Number(d.exact) : undefined,
    casualties: typeof d.people === 'number' ? d.people : undefined,
    zimma_id: d.zimma_id, zimma_code: d.code,
  };
}
export function noteFromChange(c: Change): string | undefined {
  const { unit, hospital } = c.data;
  if (c.type === 'hospital.accepted' && hospital) return `Hospital accepted: ${hospital.name}`;
  if (c.type === 'unit.arrived') return 'Zimma ambulance has arrived';
  if (c.type === 'emergency.closed') return 'Closed in Zimma';
  if ((c.type === 'unit.accepted' || c.type === 'unit.moved') && unit) return `${unit.label} on the way, about ${unit.eta_min} min`;
  return undefined;
}
