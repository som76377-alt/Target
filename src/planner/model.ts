export type TaskStatus = 'inbox' | 'todo' | 'doing' | 'done';
export type Priority = 'low' | 'normal' | 'high';
export type Task = { id:string; title:string; notes:string; status:TaskStatus; priority:Priority; dueDate:string; scheduledAt:string; reminderAt:string; board:string; createdAt:number; updatedAt:number; completedAt:number|null; };
export type Habit = { id:string; name:string; color:string; targetDays:number[]; createdAt:number; checks:Record<string,boolean>; };
export type Board = { id:string; name:string; color:string; };
export type Session = { id:string; startedAt:number; durationMs:number; subject:string; questions:number; kind:'focus'|'stopwatch'; taskId?:string; };
export type PlannerData = { version:2; tasks:Task[]; habits:Habit[]; boards:Board[]; sessions:Session[]; };
export const todayKey = (d=new Date()) => { const x=new Date(d.getTime()-d.getTimezoneOffset()*60000); return x.toISOString().slice(0,10); };
export const uid = () => globalThis.crypto?.randomUUID?.() ?? 'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export const defaultData = ():PlannerData => ({version:2,tasks:[],habits:[{id:'habit-read',name:'Read / revise',color:'#a2a77b',targetDays:[0,1,2,3,4,5,6],createdAt:Date.now(),checks:{}}],boards:[{id:'board-study',name:'Study plan',color:'#a2a77b'},{id:'board-personal',name:'Personal',color:'#c27c61'}],sessions:[]});
export function migrateData(raw:unknown):PlannerData {
  const base=defaultData();
  if(!raw || typeof raw!=='object') return base;
  const x=raw as Record<string,unknown>;
  if(x.version===2 && Array.isArray(x.tasks) && Array.isArray(x.habits) && Array.isArray(x.boards) && Array.isArray(x.sessions)) return x as PlannerData;
  const oldSessions=Array.isArray(x.sessions)?x.sessions as Record<string,unknown>[]:[];
  const legacy=(()=>{try{return JSON.parse(localStorage.getItem('target.sessions.v1')||'[]') as Record<string,unknown>[]}catch{return []}})();
  const sessions=(oldSessions.length?oldSessions:legacy).filter(s=>typeof s.id==='string').map(s=>({id:String(s.id),startedAt:Number(s.startedAt)||Date.now(),durationMs:Number(s.durationMs)||0,subject:String(s.subject||'Other'),questions:Number(s.questions)||0,kind:s.kind==='stopwatch'?'stopwatch' as const:'focus' as const}));
  return {...base,sessions};
}
export function readPlanner():PlannerData { try { const raw=localStorage.getItem('target.planner.v2'); return migrateData(raw?JSON.parse(raw):null); } catch { return defaultData(); } }
export function writePlanner(data:PlannerData) { try { localStorage.setItem('target.planner.v2',JSON.stringify({...data,version:2})); } catch { /* Keep the app usable if storage is unavailable. */ } }
export const dateLabel=(key:string,opts:Intl.DateTimeFormatOptions={weekday:'short',day:'numeric',month:'short'})=> key ? new Intl.DateTimeFormat('en-IN',opts).format(new Date(key+'T12:00:00')) : 'No date';
export const startOfWeek=(date:Date)=>{const d=new Date(date);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d;};
export const shiftDate=(date:Date,days:number)=>{const d=new Date(date);d.setDate(d.getDate()+days);return d;};
