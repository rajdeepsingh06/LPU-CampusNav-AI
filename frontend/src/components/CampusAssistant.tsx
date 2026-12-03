import { useEffect, useRef, useState } from 'react'
import { Sparkles, X, Send } from 'lucide-react'
export type AiAction = { action: 'locate' | 'route' | 'answer'; message: string; locationIds: string[] }
type Props = { startId: string; selectedId: string; onAction: (action: AiAction) => string }
export default function CampusAssistant({ startId, selectedId, onAction }: Props) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<{role:'user'|'ai'; text:string}[]>([])
  const latestAction = useRef(onAction)
  useEffect(() => { latestAction.current = onAction }, [onAction])
  async function submit() {
    const message = input.trim()
    if (!message || busy) return
    setInput(''); setBusy(true); setMessages(previous => [...previous, {role:'user',text:message}])
    try {
      const response = await fetch('/api/campus-ai', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,startId,selectedId}),signal:AbortSignal.timeout(50000)})
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Assistant unavailable')
      if (!['locate','route','answer'].includes(data.action) || !Array.isArray(data.locationIds) || typeof data.message !== 'string') throw new Error('Invalid assistant response')
      const result = latestAction.current(data as AiAction)
      setMessages(previous => [...previous,{role:'ai',text:[data.message,result].filter(Boolean).join('\n\n')}])
    } catch (error) {
      setMessages(previous => [...previous,{role:'ai',text:`${error instanceof Error ? error.message : 'Assistant unavailable.'} If needed, check that the Gemini backend is running. Manual search and routes still work.`}])
    } finally { setBusy(false) }
  }
  if (!open) return <button type="button" onClick={()=>setOpen(true)} className="absolute bottom-10 right-4 z-20 flex items-center gap-2 rounded-full bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-xl"><Sparkles size={18}/> Ask Gemini</button>
  return <section aria-label="Gemini campus assistant" className="absolute bottom-8 right-2 z-30 flex max-h-[calc(100%-2.5rem)] w-[min(350px,calc(100%-1rem))] flex-col rounded-2xl border border-slate-600 bg-slate-900 text-white shadow-2xl md:right-4">
    <header className="flex items-center justify-between gap-2 border-b border-slate-700 px-4 py-3"><div className="flex items-center gap-2"><Sparkles size={20} className="text-blue-400"/><div><h2 className="font-semibold">Campus AI</h2><p className="text-xs text-slate-400">Powered by Gemini</p></div></div><button type="button" aria-label="Close assistant" onClick={()=>setOpen(false)}><X size={20}/></button></header>
    <div className="min-h-0 flex-1 overflow-y-auto p-3 text-sm" aria-live="polite">
      {messages.length===0 && <div className="space-y-2 text-slate-300"><p>Ask in English, Hindi, Punjabi or Hinglish. I can find mapped blocks and plan walking routes.</p>{['Show Block 58','Take me from Block 34 to Block 58','Block 34 se library ka rasta batao'].map(example=><button key={example} type="button" onClick={()=>setInput(example)} className="block w-full rounded-lg border border-slate-600 p-2 text-left text-xs hover:border-blue-400">{example}</button>)}</div>}
      {messages.map((m,i)=><div key={i} className={`mb-2 whitespace-pre-wrap break-words rounded-xl p-3 ${m.role==='user'?'ml-6 bg-blue-700':'mr-3 bg-slate-800'}`}>{m.text}</div>)}
      {busy&&<p className="p-2 text-slate-300">Gemini is processing your request…</p>}
    </div>
    <form className="flex gap-2 border-t border-slate-700 p-3" onSubmit={e=>{e.preventDefault();void submit()}}><input aria-label="Ask Gemini" maxLength={1000} value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask about LPU…" className="min-w-0 flex-1 rounded-lg bg-slate-800 px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-blue-500"/><button type="submit" aria-label="Send" disabled={busy||!input.trim()} className="rounded-lg bg-blue-600 p-2 disabled:opacity-50"><Send size={18}/></button></form>
    <p className="px-3 pb-2 text-[10px] text-slate-400">Campus locations are approximate. Messages are sent to Gemini; do not enter private information.</p>
  </section>
}
