import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react'
import { LoaderCircle, X } from 'lucide-react'
import type { Locale, SchoolRecord } from '../types'
import { institutionNameParts } from '../data/institutionNames'

export function Button({ children, variant='primary', className='', loading=false, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?:'primary'|'secondary'|'ghost'|'danger'; loading?:boolean }) {
  const styles = { primary:'bg-pine-600 text-white hover:bg-pine-700 shadow-soft', secondary:'surface hover:border-pine-300', ghost:'hover:bg-pine-600/7 text-muted hover:text-[var(--text)]', danger:'text-red-700 dark:text-red-300 hover:bg-red-500/10' }
  return <button className={`focus-ring inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`} disabled={loading || props.disabled} {...props}>{loading && <LoaderCircle size={15} className="animate-spin" />}{children}</button>
}

export function IconButton({ label, children, className='', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label:string; children:ReactNode }) {
  return <button aria-label={label} title={label} className={`focus-ring inline-grid h-9 w-9 place-items-center rounded-full text-muted transition hover:bg-pine-600/8 hover:text-[var(--text)] ${className}`} {...props}>{children}</button>
}

export function StatusDot({ status }:{status:'unknown'|'inferred'|'confirmed'}) { return <span className={`inline-block h-1.5 w-1.5 rounded-full ${status==='confirmed'?'bg-pine-500':status==='inferred'?'bg-gold-400':'bg-black/15 dark:bg-white/20'}`} /> }

export function InstitutionName({school,locale,size='md',className='',...props}:{school:SchoolRecord;locale:Locale;size?:'xs'|'sm'|'md'|'lg';className?:string}&HTMLAttributes<HTMLSpanElement>){
  const name=institutionNameParts(school,locale)
  return <span className={`institution-name institution-name-${size} ${className}`} {...props}><span className="institution-name-primary">{name.primary}</span>{name.secondary&&<span className="institution-name-secondary">{name.secondary}</span>}</span>
}

export function Modal({ children, onClose, label }:{children:ReactNode;onClose:()=>void;label:string}) {
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={label} onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><div className="glass max-h-[92vh] w-full max-w-3xl overflow-auto rounded-t-[28px] p-5 sm:rounded-[28px] sm:p-7"><div className="sticky top-0 z-10 flex justify-end"><IconButton label={label} onClick={onClose} className="glass"><X size={18}/></IconButton></div>{children}</div></div>
}

export function SectionHeading({ eyebrow,title,action }:{eyebrow?:string;title:string;action?:ReactNode}) { return <div className="mb-5 flex items-end justify-between gap-4"><div>{eyebrow&&<p className="mb-1 text-[11px] font-semibold uppercase text-gold-600 dark:text-gold-200">{eyebrow}</p>}<h2 className="text-xl font-semibold">{title}</h2></div>{action}</div> }

export function EmptyState({ icon,title,body,action }:{icon:ReactNode;title:string;body:string;action?:ReactNode}) { return <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-pine-600/8 text-pine-600 dark:text-pine-300">{icon}</div><h3 className="font-semibold">{title}</h3><p className="mt-2 max-w-sm text-sm leading-6 text-muted">{body}</p>{action&&<div className="mt-5">{action}</div>}</div> }
