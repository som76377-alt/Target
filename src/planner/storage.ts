import type {PlannerData} from './model';
import {migrateData} from './model';
const DB='target-planner'; const STORE='workspace'; const KEY='planner';
export async function loadData(fallback:PlannerData):Promise<PlannerData>{
  if(typeof indexedDB==='undefined') return fallback;
  try { const db=await openDb(); const value=await new Promise<unknown>((resolve,reject)=>{const tx=db.transaction(STORE,'readonly');const req=tx.objectStore(STORE).get(KEY);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});db.close();return value?migrateData(value):fallback; } catch { return fallback; }
}
export async function persistData(data:PlannerData):Promise<void>{
  if(typeof indexedDB==='undefined')return;
  try { const db=await openDb();await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put({...data,version:2},KEY);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});db.close(); } catch { /* localStorage mirror remains available */ }
}
function openDb():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
