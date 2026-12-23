export class TFolder {}
export class TFile {}
export function normalizePath(p) { return String(p).replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\/$/, "/"); }
