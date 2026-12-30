export const ZONE = "Asia/Dhaka";
const iso = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE });
export const isoDate = (d: Date) => iso.format(d);
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86_400_000);
export const shiftDate = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** "2027-01-04" and "14:30" on the wall clock of the warehouse. */
export const moment = (day: string, time: string) => new Date(`${day}T${time}:00+06:00`);
