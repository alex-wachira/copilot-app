// ============================================================
// Beta feedback — drivers tell you what's broken or missing.
// Saved to the "feedback" table in Supabase (you read it in
// Table Editor → feedback). Drivers can send, never read others'.
// ============================================================

import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Card } from '../components/UI'

export const APP_VERSION = 'beta-1'

const KINDS = [
  ['bug',   '🐞 Something broke'],
  ['idea',  '💡 Idea or wish'],
  ['other', '💬 Other'],
]

export default function FeedbackScreen({ onBack, lastScreen }) {
  const [kind, setKind]       = useState('bug')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent]       = useState(false)
  const [error, setError]     = useState('')

  const send = async () => {
    if (message.trim().length < 3) return
    setSending(true); setError('')
    try {
      const { error } = await supabase.from('feedback').insert({
        kind,
        message: message.trim().slice(0, 2000),
        screen: lastScreen || null,
        device: navigator.userAgent.slice(0, 200),
        app_version: APP_VERSION,
      })
      if (error) throw error
      setSent(true); setMessage('')
    } catch {
      setError('Could not send — check your connection and try again.')
    } finally {
      setSending(false)   // never leave the button stuck on "Sending..."
    }
  }

  return (
    <div className="screen" style={{ padding:'0 16px' }}>
      <div style={{ padding:'20px 0 4px', display:'flex', alignItems:'center', gap:10 }}>
        <button onClick={onBack} style={{ background:'none', border:'1px solid var(--border)', borderRadius:10, width:34, height:34, display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', color:'var(--text-primary)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <div>
          <div style={{ fontSize:13, color:'var(--text-muted)' }}>help shape Co-Pilot</div>
          <div style={{ fontSize:22, fontWeight:600, letterSpacing:'-0.3px' }}>Send feedback</div>
        </div>
      </div>

      {sent ? (
        <Card style={{ margin:'14px 0', textAlign:'center', padding:'24px 16px' }}>
          <div style={{ fontSize:36, marginBottom:8 }}>🙏</div>
          <div style={{ fontSize:16, fontWeight:600, marginBottom:6 }}>Thanks — got it!</div>
          <div style={{ fontSize:13, color:'var(--text-muted)', lineHeight:1.5, marginBottom:14 }}>Every message is read. Beta drivers like you decide what gets built next.</div>
          <button onClick={() => setSent(false)} style={btn('var(--surface)', 'var(--text-primary)', true)}>Send another</button>
        </Card>
      ) : (
        <Card style={{ margin:'14px 0' }}>
          <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:12 }}>
            {KINDS.map(([id, label]) => (
              <button key={id} onClick={() => setKind(id)} style={{ padding:'6px 12px', borderRadius:20, border: kind===id?'2px solid #141414':'1px solid var(--border)', background: kind===id?'#141414':'var(--surface)', color: kind===id?'#fff':'var(--text-secondary)', fontSize:13, fontWeight:500, cursor:'pointer' }}>{label}</button>
            ))}
          </div>
          <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={2000} rows={6}
            placeholder={kind === 'bug' ? 'What happened? What did you expect? Which screen?' : kind === 'idea' ? 'What would make Co-Pilot more useful on your shifts?' : 'Tell us anything…'}
            style={{ width:'100%', boxSizing:'border-box', padding:'11px 12px', borderRadius:10, border:'1px solid var(--border)', background:'var(--bg)', color:'var(--text-primary)', fontSize:14, fontFamily:'DM Sans,sans-serif', resize:'vertical', outline:'none' }}/>
          <div style={{ fontSize:11, color:'var(--text-muted)', margin:'6px 2px 12px' }}>Please don't include passwords or bank details. We'll attach your phone type so we can fix bugs faster.</div>
          {error && <div style={{ fontSize:13, color:'var(--coral)', marginBottom:10 }}>{error}</div>}
          <button onClick={send} disabled={sending || message.trim().length < 3} style={btn('#141414', '#fff', message.trim().length >= 3 && !sending)}>
            {sending ? 'Sending…' : 'Send feedback'}
          </button>
        </Card>
      )}
    </div>
  )
}

const btn = (bg, color, on) => ({ width:'100%', padding:'13px', borderRadius:12, border: bg==='var(--surface)'?'1px solid var(--border)':'none', background:bg, color, fontSize:15, fontWeight:600, cursor: on?'pointer':'default', opacity: on?1:0.5 })
