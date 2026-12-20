import { useState, useEffect, useRef } from 'react'
import { PLATFORMS } from '../lib/platforms'
import { onSyncStatus } from '../lib/cloudSync'
import { scanTripImage } from '../lib/tripScan'
import { store } from '../lib/userStorage'
import {
  startShift, getActiveShift, logTripToShift, logExpenseToShift, endShift,
  computeShiftStats, getShiftHistory, updateTrip, deleteTrip, setOdometer,
} from '../lib/shiftService'
import { Card, SectionLabel } from '../components/UI'

const QUICK_PLATFORMS = ['uber','lyft','doordash','ubereats','grubhub']
const EXPENSE_CATS = [['fuel','⛽ Gas'],['tolls','🛣 Tolls'],['parking','🅿️ Parking'],['other','📦 Other']]
const ODO_KEY = 'copilot_last_odometer'
// $/hr means nothing for a 3-minute shift — wait 15 minutes before showing it
const rate = (st, key) => st.hoursElapsed < 0.25 ? '—' : `$${Number(st[key]).toFixed(2)}`

export default function ShiftScreen({ driver }) {
  const myPlatforms = driver?.platforms?.length ? driver.platforms : QUICK_PLATFORMS
  const [shift, setShift]       = useState(getActiveShift())
  const [sync, setSync]         = useState('idle')
  useEffect(() => onSyncStatus(setSync), [])
  const [, forceTick]           = useState(0)
  const [showTripForm, setTrip] = useState(false)
  const [showExpForm, setExp]   = useState(false)
  const [tripPlatform, setTP]   = useState(myPlatforms[0])
  const [tripPayout, setPayout] = useState('')
  const [tripTip, setTipVal]    = useState('')
  const [tripMiles, setMiles]   = useState('')
  const [fromScan, setFromScan] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanMsg, setScanMsg]   = useState('')
  const [scanList, setScanList] = useState(null)      // several trips read from one screenshot
  const [editTrip, setEditTrip] = useState(null)      // trip being corrected
  const [expCat, setExpCat]     = useState('fuel')
  const [expAmount, setExpAmt]  = useState('')
  const [endSummary, setEndSummary] = useState(null)
  const [odoStart, setOdoStart] = useState(() => store.getItem(ODO_KEY) || '')
  const [ending, setEnding]     = useState(false)
  const [odoEnd, setOdoEnd]     = useState('')
  const [odoErr, setOdoErr]     = useState('')
  const [fixShift, setFixShift] = useState(null)      // past shift whose odometer is being fixed
  const fileRef = useRef(null)

  // Live timer tick every 30s
  useEffect(() => {
    if (!shift) return
    const t = setInterval(() => forceTick(x => x + 1), 30000)
    return () => clearInterval(t)
  }, [shift])

  const stats = computeShiftStats(shift)
  const history = getShiftHistory()
  const rememberOdo = (v) => { try { if (v) store.setItem(ODO_KEY, String(v)) } catch {} }

  // ── Start / end ────────────────────────────────────────────
  const handleStart = () => {
    setEndSummary(null)
    rememberOdo(odoStart)
    setShift(startShift(Number(odoStart) || 0))
  }
  const handleEnd = () => {
    const start = Number(shift.startingMileage) || 0
    const end = Number(odoEnd) || 0
    if (end && start && end < start) { setOdoErr(`That's lower than your start reading (${start.toLocaleString()}). Check the number.`); return }
    if (end && start && end - start > 1500) { setOdoErr('That\'s over 1,500 miles in one shift — check the number.'); return }
    let ended
    try { ended = endShift(end) }
    catch { setOdoErr("Couldn't save this shift — your phone's storage may be full. Your shift is still running."); return }
    rememberOdo(end)
    if (end) setOdoStart(String(end))
    setEndSummary(computeShiftStats(ended))
    setShift(null); setEnding(false); setOdoEnd(''); setOdoErr('')
  }

  // ── Trips ──────────────────────────────────────────────────
  const resetTripForm = () => { setPayout(''); setTipVal(''); setMiles(''); setFromScan(false); setScanMsg('') }
  const handleLogTrip = () => {
    if (!tripPayout && !tripTip) return
    setShift({ ...logTripToShift({ platform: tripPlatform, payout: tripPayout, tip: tripTip, miles: tripMiles, source: fromScan ? 'scan' : undefined }) })
    resetTripForm(); setTrip(false)
  }

  const handleScanFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setScanning(true); setScanMsg(''); setScanList(null)
    try {
      const { trips, note } = await scanTripImage(file)
      if (!trips.length) { setScanMsg(note || 'No trips found in that picture.'); return }
      const known = new Set((shift?.trips || []).map(t => `${t.platform}|${t.payout}|${t.tip}`))
      if (trips.length === 1) {
        const t = trips[0]
        setTP(PLATFORMS[t.platform] ? t.platform : tripPlatform)
        setPayout(String(t.payout || '')); setTipVal(t.tip ? String(t.tip) : ''); setMiles(t.miles != null ? String(t.miles) : '')
        setFromScan(true)
        setScanMsg(known.has(`${t.platform}|${t.payout}|${t.tip}`) ? '⚠️ This looks like a trip you already logged.' : '')
      } else {
        setScanList(trips.map((t, i) => ({ ...t, key: i, keep: !known.has(`${t.platform}|${t.payout}|${t.tip}`), dup: known.has(`${t.platform}|${t.payout}|${t.tip}`) })))
      }
    } catch (err) {
      setScanMsg(err.message)
    } finally { setScanning(false) }
  }
  const saveScanList = () => {
    let s = null
    for (const t of scanList.filter(x => x.keep)) {
      s = logTripToShift({ platform: PLATFORMS[t.platform] ? t.platform : 'other', payout: t.payout, tip: t.tip, miles: t.miles || 0, source: 'scan' })
    }
    if (s) setShift({ ...s })
    setScanList(null); setTrip(false)
  }

  const saveEdit = () => {
    const s = updateTrip(shift.id, editTrip.id, editTrip)
    if (s) setShift({ ...s })
    setEditTrip(null)
  }
  const removeTrip = () => {
    const s = deleteTrip(shift.id, editTrip.id)
    if (s) setShift({ ...s })
    setEditTrip(null)
  }

  const handleLogExpense = () => {
    if (!expAmount) return
    setShift({ ...logExpenseToShift({ category: expCat, amount: expAmount }) })
    setExpAmt(''); setExp(false)
  }

  const saveFix = () => {
    setOdometer(fixShift.id, { start: fixShift.start, end: fixShift.end })
    setFixShift(null); forceTick(x => x + 1)
  }

  return (
    <div className="screen" style={{ padding:'0 16px' }}>
      <div style={{ padding:'20px 0 4px' }}>
        <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:2 }}>live tracking</div>
        <div style={{ fontSize:24, fontWeight:600, letterSpacing:'-0.3px' }}>Shift Tracker</div>
        <SyncBadge status={sync} />
      </div>

      {/* ── No active shift ── */}
      {!shift && !endSummary && (
        <div style={{ background:'#141414', borderRadius:20, padding:'24px 20px', margin:'12px 0 10px', textAlign:'center' }}>
          <div style={{ fontSize:40, marginBottom:8 }}>🏁</div>
          <div style={{ fontSize:18, fontWeight:600, color:'#fff', marginBottom:6 }}>Ready to drive?</div>
          <div style={{ fontSize:13, color:'rgba(255,255,255,0.45)', marginBottom:16, lineHeight:1.5 }}>
            Enter your odometer so every mile counts — including driving to pickups and between trips. That's tax-deductible too.
          </div>
          <OdoInput label="Odometer now" value={odoStart} onChange={setOdoStart} dark />
          <button onClick={handleStart} style={{ width:'100%', padding:'15px', borderRadius:14, border:'none', background:'var(--amber)', color:'#141414', fontSize:16, fontWeight:700, cursor:'pointer', marginTop:12 }}>
            ▶ Start shift
          </button>
          {!odoStart && <div style={{ fontSize:11, color:'rgba(255,255,255,0.35)', marginTop:8 }}>You can skip the odometer — miles will come from your trips instead.</div>}
        </div>
      )}

      {/* ── Shift ended summary ── */}
      {endSummary && (
        <div style={{ background:'var(--teal-light)', border:'2px solid var(--teal)', borderRadius:16, padding:'18px', margin:'12px 0 10px' }}>
          <div style={{ fontSize:16, fontWeight:700, color:'var(--teal-dark)', marginBottom:12 }}>✓ Shift complete!</div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
            {[
              ['Gross earned', `$${endSummary.grossEarnings}`],
              ['Duration', endSummary.elapsedLabel],
              ['Trips', endSummary.tripCount],
              ['True $/hr', rate(endSummary, 'trueHourlyRate')],
              ['Miles driven', `${endSummary.drivenMiles}`],
              endSummary.deadMiles != null ? ['Dead miles', `${endSummary.deadMiles}`] : ['Tax deduction', `$${(endSummary.drivenMiles * 0.725).toFixed(2)}`],
            ].map(([l,v]) => (
              <div key={l} style={{ background:'rgba(255,255,255,0.6)', borderRadius:10, padding:'10px', textAlign:'center' }}>
                <div style={{ fontSize:11, color:'var(--text-muted)' }}>{l}</div>
                <div style={{ fontSize:18, fontWeight:700, color:'var(--text-primary)' }}>{v}</div>
              </div>
            ))}
          </div>
          {endSummary.deadMiles != null && (
            <div style={{ fontSize:12, color:'var(--teal-dark)', marginTop:10, lineHeight:1.5 }}>
              All {endSummary.drivenMiles} miles count for taxes ≈ <strong>${(endSummary.drivenMiles * 0.725).toFixed(2)}</strong> deduction — including {endSummary.deadMiles} unpaid miles.
            </div>
          )}
          <button onClick={() => setEndSummary(null)} style={{ width:'100%', marginTop:12, padding:'12px', borderRadius:11, border:'none', background:'#141414', color:'#fff', fontSize:14, fontWeight:600, cursor:'pointer' }}>
            Done
          </button>
        </div>
      )}

      {/* ── Active shift dashboard ── */}
      {shift && stats && (
        <>
          {/* Live earnings hero */}
          <div style={{ background:'#141414', borderRadius:20, padding:'20px', margin:'12px 0 10px', position:'relative', overflow:'hidden' }}>
            <div style={{ position:'absolute', top:14, right:16, display:'flex', alignItems:'center', gap:5 }}>
              <div style={{ width:7, height:7, borderRadius:'50%', background:'#1D9E75', animation:'pulse 2s infinite' }}/>
              <span style={{ fontSize:11, color:'rgba(255,255,255,0.5)' }}>LIVE · {stats.elapsedLabel}</span>
            </div>
            <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.3}}`}</style>
            <div style={{ fontSize:12, color:'rgba(255,255,255,0.45)', marginBottom:2 }}>Earned this shift</div>
            <div style={{ fontSize:44, fontWeight:700, color:'#fff', letterSpacing:'-1.5px', lineHeight:1 }}>${stats.grossEarnings.toFixed(2)}</div>
            <div style={{ display:'flex', gap:14, marginTop:14 }}>
              <div><div style={{ fontSize:11, color:'rgba(255,255,255,0.4)' }}>Gross $/hr</div><div style={{ fontSize:17, fontWeight:600, color:'var(--amber)' }}>{rate(stats, 'grossPerHour')}</div></div>
              <div><div style={{ fontSize:11, color:'rgba(255,255,255,0.4)' }}>Trips</div><div style={{ fontSize:17, fontWeight:600, color:'#fff' }}>{stats.tripCount}</div></div>
              <div><div style={{ fontSize:11, color:'rgba(255,255,255,0.4)' }}>Trip miles</div><div style={{ fontSize:17, fontWeight:600, color:'#fff' }}>{stats.totalMiles}</div></div>
            </div>
            <div style={{ fontSize:10, color:'rgba(255,255,255,0.3)', marginTop:10 }}>
              {shift.startingMileage ? `Started at ${Number(shift.startingMileage).toLocaleString()} mi on the odometer` : 'No starting odometer — miles come from your trips'} · TRUE $/hr shows when you end the shift
            </div>
          </div>

          {/* Quick actions */}
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:10 }}>
            <button onClick={() => { setTrip(p=>!p); setExp(false); resetTripForm(); setScanList(null) }} style={{ padding:'13px', borderRadius:12, border:'none', background:'var(--teal)', color:'#fff', fontSize:14, fontWeight:600, cursor:'pointer' }}>
              + Log trip
            </button>
            <button onClick={() => { setExp(p=>!p); setTrip(false) }} style={{ padding:'13px', borderRadius:12, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text-primary)', fontSize:14, fontWeight:600, cursor:'pointer' }}>
              + Log expense
            </button>
          </div>

          {/* Trip form */}
          {showTripForm && !scanList && (
            <Card style={{ marginBottom:10 }}>
              <input ref={fileRef} type="file" accept="image/*" onChange={handleScanFile} style={{ display:'none' }}/>
              <button onClick={() => fileRef.current?.click()} disabled={scanning} style={{ width:'100%', padding:'12px', borderRadius:10, border:'2px dashed var(--teal)', background:'var(--teal-light)', color:'var(--teal-dark)', fontSize:14, fontWeight:600, cursor: scanning?'default':'pointer', marginBottom:10 }}>
                {scanning ? '🔍 Reading your screenshot…' : '📷 Scan trip screenshot'}
              </button>
              {fromScan && <div style={{ fontSize:12, color:'var(--teal-dark)', marginBottom:8, lineHeight:1.45 }}>✓ Filled in from your screenshot. Check it matches the {PLATFORMS[tripPlatform]?.name || 'app'} app and fix anything before saving.</div>}
              {scanMsg && <div style={{ fontSize:12, color:'var(--coral)', marginBottom:8 }}>{scanMsg}</div>}
              <div style={{ display:'flex', gap:5, marginBottom:10, overflowX:'auto' }}>
                {myPlatforms.map(id => (
                  <button key={id} onClick={()=>setTP(id)} style={{ padding:'5px 11px', borderRadius:20, border: tripPlatform===id?'2px solid #141414':'1px solid var(--border)', background: tripPlatform===id?'#141414':'var(--surface)', color: tripPlatform===id?'#fff':'var(--text-secondary)', fontSize:12, fontWeight:500, cursor:'pointer', flexShrink:0 }}>
                    {PLATFORMS[id]?.name}
                  </button>
                ))}
              </div>
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8, marginBottom:10 }}>
                <div><div style={lblStyle}>Payout $</div><input type="number" inputMode="decimal" value={tripPayout} onChange={e=>setPayout(e.target.value)} placeholder="12.50" style={inputStyle}/></div>
                <div><div style={lblStyle}>Tip $</div><input type="number" inputMode="decimal" value={tripTip} onChange={e=>setTipVal(e.target.value)} placeholder="3.00" style={inputStyle}/></div>
                <div><div style={lblStyle}>Trip miles</div><input type="number" inputMode="decimal" value={tripMiles} onChange={e=>setMiles(e.target.value)} placeholder="4.2" style={inputStyle}/></div>
              </div>
              <button onClick={handleLogTrip} disabled={!tripPayout && !tripTip} style={{ width:'100%', padding:'11px', borderRadius:10, border:'none', background: (tripPayout||tripTip)?'var(--teal)':'var(--gray-50)', color: (tripPayout||tripTip)?'#fff':'var(--text-muted)', fontSize:14, fontWeight:600, cursor: (tripPayout||tripTip)?'pointer':'default' }}>
                Save trip
              </button>
            </Card>
          )}

          {/* Several trips read from one screenshot */}
          {scanList && (
            <Card style={{ marginBottom:10 }}>
              <div style={{ fontSize:14, fontWeight:600, marginBottom:4 }}>Found {scanList.length} trips</div>
              <div style={{ fontSize:12, color:'var(--text-muted)', marginBottom:10, lineHeight:1.45 }}>Check each one against the app. Untick any you don't want — trips that look already logged are unticked.</div>
              {scanList.map((t, i) => (
                <div key={t.key} style={{ display:'grid', gridTemplateColumns:'22px 1fr 1fr 1fr', gap:6, alignItems:'center', marginBottom:6, opacity: t.keep ? 1 : 0.45 }}>
                  <input type="checkbox" checked={t.keep} onChange={e => setScanList(l => l.map((x,j) => j===i ? { ...x, keep:e.target.checked } : x))}/>
                  <NumCell label={`${PLATFORMS[t.platform]?.name || 'Other'} $`} value={t.payout} onChange={v => setScanList(l => l.map((x,j) => j===i ? { ...x, payout:v } : x))}/>
                  <NumCell label="Tip $" value={t.tip} onChange={v => setScanList(l => l.map((x,j) => j===i ? { ...x, tip:v } : x))}/>
                  <NumCell label="Miles" value={t.miles ?? ''} onChange={v => setScanList(l => l.map((x,j) => j===i ? { ...x, miles:v } : x))}/>
                  {t.dup && <div style={{ gridColumn:'2 / 5', fontSize:10, color:'var(--amber-dark)', marginTop:-2 }}>Looks already logged{t.time ? ` · ${t.time}` : ''}</div>}
                  {!t.dup && t.time && <div style={{ gridColumn:'2 / 5', fontSize:10, color:'var(--text-muted)', marginTop:-2 }}>{t.time}</div>}
                </div>
              ))}
              <div style={{ display:'flex', gap:8, marginTop:8 }}>
                <button onClick={() => setScanList(null)} style={{ flex:1, padding:'11px', borderRadius:10, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text-primary)', fontSize:14, cursor:'pointer' }}>Cancel</button>
                <button onClick={saveScanList} disabled={!scanList.some(t => t.keep)} style={{ flex:2, padding:'11px', borderRadius:10, border:'none', background:'var(--teal)', color:'#fff', fontSize:14, fontWeight:600, cursor:'pointer' }}>
                  Save {scanList.filter(t => t.keep).length} trip{scanList.filter(t => t.keep).length === 1 ? '' : 's'}
                </button>
              </div>
            </Card>
          )}

          {/* Expense form */}
          {showExpForm && (
            <Card style={{ marginBottom:10 }}>
              <div style={{ display:'flex', gap:5, marginBottom:10, flexWrap:'wrap' }}>
                {EXPENSE_CATS.map(([id,label]) => (
                  <button key={id} onClick={()=>setExpCat(id)} style={{ padding:'5px 11px', borderRadius:20, border: expCat===id?'2px solid #141414':'1px solid var(--border)', background: expCat===id?'#141414':'var(--surface)', color: expCat===id?'#fff':'var(--text-secondary)', fontSize:12, fontWeight:500, cursor:'pointer' }}>
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ display:'flex', gap:8 }}>
                <input type="number" inputMode="decimal" value={expAmount} onChange={e=>setExpAmt(e.target.value)} placeholder="Amount $" style={{ ...inputStyle, flex:1 }}/>
                <button onClick={handleLogExpense} disabled={!expAmount} style={{ padding:'10px 18px', borderRadius:10, border:'none', background: expAmount?'#141414':'var(--gray-50)', color: expAmount?'#fff':'var(--text-muted)', fontSize:14, fontWeight:600, cursor: expAmount?'pointer':'default' }}>
                  Save
                </button>
              </div>
            </Card>
          )}

          {/* Trips this shift — tap to fix */}
          {shift.trips.length > 0 && (
            <>
              <SectionLabel>Trips this shift · tap to fix</SectionLabel>
              <Card style={{ padding:0, overflow:'hidden', marginBottom:10 }}>
                {[...shift.trips].reverse().map((t,i,arr) => (
                  editTrip?.id === t.id ? (
                    <div key={t.id} style={{ padding:'10px 14px', borderBottom: i<arr.length-1?'1px solid var(--border)':'none', background:'var(--gray-50)' }}>
                      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:6, marginBottom:8 }}>
                        <NumCell label="Payout $" value={editTrip.payout} onChange={v => setEditTrip(e => ({ ...e, payout:v }))}/>
                        <NumCell label="Tip $" value={editTrip.tip} onChange={v => setEditTrip(e => ({ ...e, tip:v }))}/>
                        <NumCell label="Miles" value={editTrip.miles} onChange={v => setEditTrip(e => ({ ...e, miles:v }))}/>
                      </div>
                      <div style={{ display:'flex', gap:6 }}>
                        <button onClick={removeTrip} style={{ padding:'8px 12px', borderRadius:8, border:'1px solid var(--coral)', background:'transparent', color:'var(--coral)', fontSize:12, cursor:'pointer' }}>Delete</button>
                        <button onClick={() => setEditTrip(null)} style={{ flex:1, padding:'8px', borderRadius:8, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text-primary)', fontSize:12, cursor:'pointer' }}>Cancel</button>
                        <button onClick={saveEdit} style={{ flex:1, padding:'8px', borderRadius:8, border:'none', background:'var(--teal)', color:'#fff', fontSize:12, fontWeight:600, cursor:'pointer' }}>Save</button>
                      </div>
                    </div>
                  ) : (
                    <div key={t.id} onClick={() => setEditTrip({ ...t })} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', borderBottom: i<arr.length-1?'1px solid var(--border)':'none', cursor:'pointer' }}>
                      <span style={{ fontSize:11, fontWeight:700, padding:'2px 7px', borderRadius:20, background:'var(--gray-50)', color:'var(--text-muted)', flexShrink:0 }}>{PLATFORMS[t.platform]?.logo || '•'}</span>
                      <div style={{ flex:1 }}>
                        <div style={{ fontSize:13, fontWeight:500 }}>${(t.payout + t.tip).toFixed(2)} {t.tip > 0 && <span style={{ color:'var(--teal)', fontSize:11 }}>(+${t.tip.toFixed(2)} tip)</span>} {t.source === 'scan' && <span title="From screenshot" style={{ fontSize:11 }}>📷</span>}</div>
                        <div style={{ fontSize:11, color:'var(--text-muted)' }}>{t.miles}mi · {new Date(t.loggedAt).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</div>
                      </div>
                      <div style={{ fontSize:12, fontWeight:600, color:'var(--text-secondary)' }}>{t.miles > 0 ? `$${((t.payout+t.tip)/t.miles).toFixed(2)}/mi` : '✏️'}</div>
                    </div>
                  )
                ))}
              </Card>
            </>
          )}

          {/* End shift */}
          {!ending ? (
            <button onClick={() => { setEnding(true); setTrip(false); setExp(false) }} style={{ width:'100%', padding:'14px', borderRadius:12, border:'2px solid var(--coral)', background:'transparent', color:'var(--coral)', fontSize:15, fontWeight:600, cursor:'pointer', marginBottom:16 }}>
              ■ End shift
            </button>
          ) : (
            <Card style={{ marginBottom:16, border:'2px solid var(--coral)' }}>
              <div style={{ fontSize:14, fontWeight:600, marginBottom:8 }}>End shift</div>
              <OdoInput label="Odometer now" value={odoEnd} onChange={v => { setOdoEnd(v); setOdoErr('') }}
                hint={shift.startingMileage ? `Started at ${Number(shift.startingMileage).toLocaleString()}` : 'No start reading — you can still add it later'} />
              {odoErr && <div style={{ fontSize:12, color:'var(--coral)', marginTop:6 }}>{odoErr}</div>}
              <div style={{ display:'flex', gap:8, marginTop:10 }}>
                <button onClick={() => { setEnding(false); setOdoErr('') }} style={{ flex:1, padding:'12px', borderRadius:10, border:'1px solid var(--border)', background:'var(--surface)', color:'var(--text-primary)', fontSize:14, cursor:'pointer' }}>Keep driving</button>
                <button onClick={handleEnd} style={{ flex:2, padding:'12px', borderRadius:10, border:'none', background:'var(--coral)', color:'#fff', fontSize:14, fontWeight:600, cursor:'pointer' }}>■ End shift</button>
              </div>
            </Card>
          )}
        </>
      )}

      {/* Shift history — tap to fix odometer */}
      {!shift && history.length > 0 && (
        <>
          <SectionLabel>Recent shifts · tap to fix miles</SectionLabel>
          <Card style={{ padding:0, overflow:'hidden', marginBottom:16 }}>
            {history.slice(0,7).map((s,i,arr) => {
              const st = computeShiftStats(s)
              const open = fixShift?.id === s.id
              return (
                <div key={s.id} style={{ borderBottom: i<arr.length-1?'1px solid var(--border)':'none' }}>
                  <div onClick={() => setFixShift(open ? null : { id:s.id, start: s.startingMileage || '', end: s.endingMileage || '' })} style={{ display:'flex', alignItems:'center', gap:10, padding:'11px 14px', cursor:'pointer' }}>
                    <div style={{ flex:1 }}>
                      <div style={{ fontSize:13, fontWeight:500 }}>{new Date(s.startTime).toLocaleDateString([],{weekday:'short', month:'short', day:'numeric'})}</div>
                      <div style={{ fontSize:11, color:'var(--text-muted)' }}>
                        {st.elapsedLabel} · {st.tripCount} trips · {st.drivenMiles} mi {st.milesSource === 'odometer' ? 'driven' : <span style={{ color:'var(--amber-dark)' }}>(add odometer)</span>}
                      </div>
                    </div>
                    <div style={{ textAlign:'right' }}>
                      <div style={{ fontSize:15, fontWeight:600 }}>${st.grossEarnings.toFixed(2)}</div>
                      <div style={{ fontSize:11, color: st.trueHourlyRate >= 15 ? 'var(--teal)':'var(--coral)' }}>{st.hoursElapsed < 0.25 ? 'short shift' : `${rate(st, 'trueHourlyRate')}/hr true`}</div>
                    </div>
                  </div>
                  {open && (
                    <div style={{ padding:'0 14px 12px', display:'grid', gridTemplateColumns:'1fr 1fr auto', gap:6, alignItems:'end' }}>
                      <NumCell label="Start odometer" value={fixShift.start} onChange={v => setFixShift(f => ({ ...f, start:v }))}/>
                      <NumCell label="End odometer" value={fixShift.end} onChange={v => setFixShift(f => ({ ...f, end:v }))}/>
                      <button onClick={saveFix} disabled={Number(fixShift.end) > 0 && Number(fixShift.end) < Number(fixShift.start)} style={{ padding:'9px 14px', borderRadius:8, border:'none', background:'var(--teal)', color:'#fff', fontSize:13, fontWeight:600, cursor:'pointer' }}>Save</button>
                    </div>
                  )}
                </div>
              )
            })}
          </Card>
        </>
      )}
    </div>
  )
}

function OdoInput({ label, value, onChange, hint, dark }) {
  return (
    <div style={{ textAlign:'left' }}>
      <div style={{ fontSize:11, color: dark ? 'rgba(255,255,255,0.5)' : 'var(--text-muted)', marginBottom:4 }}>🚗 {label}{hint ? ` · ${hint}` : ''}</div>
      <input type="number" inputMode="numeric" value={value} onChange={e => onChange(e.target.value)} placeholder="e.g. 48213"
        style={{ ...inputStyle, fontSize:18, fontWeight:600, letterSpacing:'1px', ...(dark ? { background:'rgba(255,255,255,0.08)', border:'1px solid rgba(255,255,255,0.15)', color:'#fff' } : {}) }}/>
    </div>
  )
}

function NumCell({ label, value, onChange }) {
  return (
    <div>
      <div style={{ ...lblStyle, fontSize:10, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{label}</div>
      <input type="number" inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} style={{ ...inputStyle, padding:'7px 8px', fontSize:13 }}/>
    </div>
  )
}

const lblStyle = { fontSize:11, color:'var(--text-muted)', marginBottom:4 }
const inputStyle = { width:'100%', padding:'9px 11px', borderRadius:9, border:'1px solid var(--border)', background:'var(--bg)', fontSize:14, color:'var(--text-primary)', outline:'none', fontFamily:'DM Sans,sans-serif', boxSizing:'border-box' }

// Small "is my data safe?" indicator
function SyncBadge({ status }) {
  const map = {
    saved:   ['☁️ Saved to cloud', 'var(--teal)'],
    saving:  ['⏳ Saving…', 'var(--text-muted)'],
    offline: ['📴 Offline — will save when you\'re back online', 'var(--amber-dark)'],
    error:   ['⚠️ Not saved yet — will retry', 'var(--coral)'],
  }
  const m = map[status]
  if (!m) return null
  return <div style={{ fontSize:11, fontWeight:500, color:m[1], marginTop:2 }}>{m[0]}</div>
}
