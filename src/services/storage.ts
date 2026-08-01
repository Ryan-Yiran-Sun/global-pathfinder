import type { ConversationMessage, PlanningReport, Settings, StudentProfile } from '../types'

const prefix='pathfinder.'
export interface SessionState { profile:StudentProfile; messages:ConversationMessage[]; currentQuestionId:string|null }
export const storage = {
  get<T>(key:string,fallback:T):T { try { const value=localStorage.getItem(prefix+key); return value ? JSON.parse(value) : fallback } catch { return fallback } },
  set<T>(key:string,value:T) { localStorage.setItem(prefix+key,JSON.stringify(value)) },
  session: { load:()=>storage.get<SessionState|null>('session.v2',null), save:(v:SessionState)=>storage.set('session.v2',v), clear:()=>localStorage.removeItem(prefix+'session.v2') },
  reports: { load:()=>storage.get<PlanningReport[]>('reports.v1',[]), save:(v:PlanningReport[])=>storage.set('reports.v1',v) },
  settings: { load:(fallback:Settings)=>storage.get<Settings>('settings.v1',fallback), save:(v:Settings)=>storage.set('settings.v1',{...v,providerKey:''}) },
}
