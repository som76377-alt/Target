import {afterEach,describe,expect,it} from 'vitest';
import {defaultData,migrateData,todayKey,startOfWeek,shiftDate} from '../src/planner/model';
describe('planner data',()=>{
 afterEach(()=>localStorage.clear());
 it('creates a versioned empty workspace with starter boards and habit',()=>{const d=defaultData();expect(d.version).toBe(2);expect(d.boards.length).toBeGreaterThan(0);expect(d.habits.length).toBe(1)});
 it('migrates older session records without discarding them',()=>{localStorage.setItem('target.sessions.v1',JSON.stringify([{id:'old',startedAt:10,durationMs:5000,subject:'Physics',questions:2,kind:'focus'}]));const d=migrateData(null);expect(d.sessions).toHaveLength(1);expect(d.sessions[0].id).toBe('old');expect(d.tasks).toEqual([])});
 it('normalises date keys and starts weeks on Monday',()=>{expect(todayKey(new Date('2027-01-02T12:00:00'))).toMatch(/^2027-01-02$/);expect(startOfWeek(new Date('2027-01-02T12:00:00')).getDay()).toBe(1);expect(shiftDate(new Date('2027-01-02T12:00:00'),1).getDate()).toBe(3)});
});