import {afterEach,describe,expect,it} from 'vitest';
import {defaultData,migrateData,todayKey,startOfWeek,shiftDate} from '../src/planner/model';
describe('planner data',()=>{
 afterEach(()=>localStorage.clear());
 it('creates a versioned empty workspace with starter boards and habit',()=>{const d=defaultData();expect(d.version).toBe(2);expect(d.boards.length).toBeGreaterThan(0);expect(d.habits.length).toBe(1)});
 it('migrates legacy sessions even when no planner record exists yet',()=>{localStorage.setItem('target.sessions.v1',JSON.stringify([{id:'old',startedAt:10,durationMs:5000,subject:'Physics',questions:2,kind:'focus'}]));const d=migrateData(null);expect(d.sessions).toHaveLength(1);expect(d.sessions[0].id).toBe('old');expect(d.tasks).toEqual([])});
 it('preserves a valid version-two workspace unchanged',()=>{const d=defaultData();d.tasks.push({id:'task',title:'Revise',notes:'',status:'todo',priority:'normal',dueDate:'',scheduledAt:'',reminderAt:'',board:'board-study',createdAt:1,updatedAt:1,completedAt:null});expect(migrateData(d).tasks).toHaveLength(1)});
 it('starts weeks on Monday and shifts dates by calendar days',()=>{expect(startOfWeek(new Date('2027-01-02T12:00:00')).getDay()).toBe(1);expect(shiftDate(new Date(2027,0,2),1).getDate()).toBe(3)});
});