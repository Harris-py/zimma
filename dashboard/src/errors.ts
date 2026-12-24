// Kept apart from api.ts: api.ts waits for mock.ts, so mock.ts must never import values from api.ts.
export class Expired extends Error {}
export class ApiError extends Error { constructor(message:string,readonly status:number){super(message)} }
