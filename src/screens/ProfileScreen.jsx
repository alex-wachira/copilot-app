import { useState, useRef } from 'react'
import { PLATFORMS, PLATFORM_LIST, TYPE_LABEL } from '../lib/platforms'
import { Card, SectionLabel } from '../components/UI'
import { getUnlockedAchievements } from '../lib/shiftService'
import { searchCities, saveCity, loadCity } from '../lib/cityService'
import { startUpgrade, isPro } from '../lib/proService'

const PRO_FEATURES = [
  { icon: 'robot', label: 'Co-Pilot AI assistant', desc: 'Coaching based on your own logged earnings' },
  { icon: 'camera', label: 'Trip screenshot scanner', desc: 'Snap the trip summary — payout, tip & miles fill in' },
  { icon: 'receipt-2', label: 'Tax center', desc: 'Every mile at the IRS rate + quarterly set-aside estimates' },
  { icon: 'map', label: 'Demand map for your city', desc: 'Airports, nightlife, campuses & restaurant clusters' },
  { icon: 'calendar', label: '7-day shift planner', desc: 'Busiest hours for your apps, priced at your own $/hr' },
  { icon: 'chart-line', label: 'Earnings analytics', desc: 'Best day, best hour, per-app breakdown' },
  { icon: 'coin', label: 'DoorDash tip estimator', desc: 'Rough guess at "$8+" tips before you accept' },
  { icon: 'car', label: 'Vehicle costs', desc: 'True profit per trip after gas & wear' },
]

const menuItems = [
  { icon: 'map', label: '🔮 Event Oracle', sub: 'Big venues & when crowds leave', tab: 'oracle' },
  { icon: 'chart-bar', label: '🚗 My Vehicle', sub: 'Net profit, maintenance & tax vault', tab: 'vehicle' },
  { icon: 'chart-bar', label: 'Earnings history', sub: 'Weekly & monthly breakdowns', tab: 'earnings' },
  { icon: 'map', label: 'Demand map', sub: 'Busy areas + restaurant clusters', tab: 'map' },
  { icon: 'receipt', label: 'Tax center', sub: 'Deductions, mileage, set-aside', tab: 'taxes' },
  { icon: 'bell', label: 'Notifications', sub: 'Goal, shift & tax reminders', tab: 'notifs' },
  { icon: 'trophy', label: 'Personal bests', sub: 'Your records & achievements', tab: 'board' },
  { icon: 'chart-bar', label: 'Shift planner', sub: 'Best hours for the next 7 days', tab: 'planner' },
  { icon: 'bell', label: '💬 Send feedback', sub: 'Report a bug or suggest an idea', tab: 'feedback' },
]

export default function ProfileScreen({ driver, avatar, onAvatarChange, onDriverUpdate, onSignOut, onTabChange }) {
  const [showPro, setShowPro]       = useState(false)
  const [editGoal, setEditGoal]     = useState(false)
  const [weeklyGoal, setWeeklyGoal] = useState(driver?.weeklyGoal || 1000)
  const [city, setCity]             = useState(() => driver?.city || loadCity()?.label || 'Chicago')
  const [saveNote, setSaveNote]     = useState('')
  const [editApps, setEditApps]     = useState(false)
  const [myApps, setMyApps]         = useState(driver?.platforms || ['uber'])
  const [citySearch, setCitySearch] = useState('')
  const [cityResults, setCityRes]   = useState([])
  const [editCity, setEditCity]     = useState(false)
  const pro                         = isPro()

  const handleCitySearch = async (q) => {
    setCitySearch(q)
    if (q.length >= 2) setCityRes(await searchCities(q))
    else setCityRes([])
  }

  // Show a small "Saved ✓" / error note after each database save
  const save = async (changes) => {
    const res = await onDriverUpdate?.(changes)
    setSaveNote(res?.ok === false ? 'Could not save — try again' : 'Saved ✓')
    setTimeout(() => setSaveNote(''), 2500)
  }

  const toggleGoalEdit = () => {
    if (editGoal && weeklyGoal !== driver?.weeklyGoal) save({ weeklyGoal })
    setEditGoal(p => !p)
  }

  const selectCity = (c) => {
    saveCity(c)
    setCity(c.label)
    save({ city: c.label })
    setEditCity(false)
    setCitySearch('')
    setCityRes([])
  }

  const handleUpgrade = () => {
    startUpgrade(driver?.email)
  }
  const [notifications, setNotifs]  = useState(true)
  const [darkMode, setDarkMode]     = useState(() => localStorage.getItem('copilot_theme') === 'dark')
  const [uploading, setUploading]   = useState(false)
  const achievements                = getUnlockedAchievements()
  const unlockedCount               = achievements.filter(a => a.unlocked).length

  const toggleDarkMode = () => {
    const next = !darkMode
    setDarkMode(next)
    document.documentElement.setAttribute('data-theme', next ? 'dark' : 'light')
    localStorage.setItem('copilot_theme', next ? 'dark' : 'light')
  }
  const fileRef                     = useRef(null)
  const platforms                   = driver?.platforms || ['uber']

  const handleAvatarChange = (e) => {
    const file = e.target.files[0]
    if (!file) return
    setUploading(true)
    const reader = new FileReader()
    reader.onload = async (ev) => {
      await onAvatarChange(file, ev.target.result)
      setUploading(false)
    }
    reader.readAsDataURL(file)
  }

  return (
    <div className="screen" style={{ padding:'0 16px' }}>
      <div style={{ padding:'20px 0 4px' }}>
        <div style={{ fontSize:13, color:'var(--text-muted)', marginBottom:2 }}>account</div>
        <div style={{ fontSize:24, fontWeight:600, letterSpacing:'-0.3px' }}>Profile</div>
      </div>

      {/* Driver card with avatar upload */}
      <Card style={{ marginBottom:10 }}>
        <div style={{ display:'flex', alignItems:'center', gap:14 }}>
          <div style={{ position:'relative', flexShrink:0 }}>
            <div onClick={()=>!uploading && fileRef.current?.click()} style={{ width:60, height:60, borderRadius:'50%', background: avatar?'transparent':'linear-gradient(135deg, var(--amber), var(--teal))', display:'flex', alignItems:'center', justifyContent:'center', fontSize:24, fontWeight:600, color:'#fff', cursor: uploading?'wait':'pointer', overflow:'hidden', border:'2px solid var(--border)', opacity: uploading?0.7:1, transition:'opacity 0.2s' }}>
              {avatar
                ? <img src={avatar} alt="avatar" style={{ width:'100%', height:'100%', objectFit:'cover' }}/>
                : (driver?.name||'D')[0]
              }
            </div>
            {/* Camera / uploading overlay */}
            <div onClick={()=>!uploading && fileRef.current?.click()} style={{ position:'absolute', bottom:0, right:0, width:20, height:20, borderRadius:'50%', background: uploading?'var(--teal)':'#141414', display:'flex', alignItems:'center', justifyContent:'center', cursor: uploading?'wait':'pointer', border:'2px solid var(--bg)', transition:'background 0.2s' }}>
              {uploading
                ? <div style={{ width:8, height:8, border:'2px solid rgba(255,255,255,0.4)', borderTopColor:'#fff', borderRadius:'50%', animation:'spin 0.8s linear infinite' }}/>
                : <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>
                  </svg>
              }
            </div>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleAvatarChange} style={{ display:'none' }}/>
            <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          </div>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:17, fontWeight:600 }}>{driver?.name||'Driver'}</div>
            <div style={{ fontSize:12, color: uploading?'var(--teal)':'var(--text-muted)', marginTop:2 }}>
              {uploading ? 'Uploading...' : 'Tap photo to update'}
            </div>
            <div style={{ display:'flex', gap:4, marginTop:6, flexWrap:'wrap' }}>
              {myApps.map(id=><span key={id} style={{ fontSize:11, fontWeight:600, padding:'2px 8px', borderRadius:20, background:'var(--gray-50)', color:'var(--text-muted)' }}>{PLATFORMS[id]?.name}</span>)}
            </div>
          </div>
          <div style={{ background: pro?'var(--amber-light)':'var(--teal-light)', color: pro?'var(--amber-dark)':'var(--teal-dark)', fontSize:12, fontWeight:600, padding:'4px 10px', borderRadius:20 }}>{pro?'👑 Pro':'Beta'}</div>
        </div>
      </Card>

      {/* Pro member card OR upgrade card */}
      {pro ? (
        <div style={{ background:'linear-gradient(135deg, #141414, #2a2410)', borderRadius:16, padding:'16px 18px', marginBottom:10, display:'flex', alignItems:'center', gap:12, border:'1px solid rgba(239,159,39,0.4)' }}>
          <div style={{ fontSize:26 }}>👑</div>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:15, fontWeight:700, color:'var(--amber)' }}>Pro member</div>
            <div style={{ fontSize:12, color:'rgba(255,255,255,0.5)' }}>All features unlocked</div>
          </div>
        </div>
      ) : (
      <div style={{ background:'#141414', borderRadius:16, padding:'18px', marginBottom:10, position:'relative', overflow:'hidden' }}>
        <div style={{ position:'absolute', top:-20, right:-20, width:120, height:120, borderRadius:'50%', background:'rgba(239,159,39,0.12)' }}/>
        <div style={{ fontSize:11, color:'var(--amber)', fontWeight:600, letterSpacing:'0.05em', textTransform:'uppercase', marginBottom:4 }}>Beta · everything free</div>
        <div style={{ fontSize:18, fontWeight:600, color:'#fff', marginBottom:4 }}>You have the full Co-Pilot</div>
        <div style={{ fontSize:13, color:'rgba(255,255,255,0.45)', marginBottom:12 }}>Every feature is unlocked while we're in beta. Thanks for testing!</div>

        {/* Show first 4 features always, rest on expand */}
        {PRO_FEATURES.slice(0, showPro ? PRO_FEATURES.length : 4).map(f=>(
          <div key={f.label} style={{ display:'flex', alignItems:'flex-start', gap:10, marginBottom:8 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--amber)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink:0, marginTop:2 }}><polyline points="20 6 9 17 4 12"/></svg>
            <div>
              <span style={{ fontSize:13, color:'rgba(255,255,255,0.85)', fontWeight:500 }}>{f.label}</span>
              <span style={{ fontSize:12, color:'rgba(255,255,255,0.4)', marginLeft:6 }}>{f.desc}</span>
            </div>
          </div>
        ))}

        <button onClick={()=>setShowPro(p=>!p)} style={{ background:'none', border:'none', color:'rgba(255,255,255,0.4)', fontSize:12, cursor:'pointer', padding:'4px 0', marginBottom:8 }}>
          {showPro?'Show less ↑':`+ ${PRO_FEATURES.length - 4} more features`}
        </button>

        <button onClick={() => onTabChange && onTabChange('feedback')} style={{ width:'100%', background:'var(--amber)', color:'#141414', border:'none', borderRadius:10, padding:'13px', fontSize:15, fontWeight:700, cursor:'pointer', marginTop:4 }}>
          💬 Tell us what to improve
        </button>
      </div>
      )}

      {/* Settings */}
      <SectionLabel>Settings</SectionLabel>
      <Card style={{ padding:0, overflow:'hidden', marginBottom:10 }}>

        {/* My apps */}
        <div style={{ padding:'12px 14px', borderBottom:'1px solid var(--border)' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
            <div style={{ minWidth:0 }}>
              <div style={{ fontSize:13, fontWeight:500 }}>My apps</div>
              <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{myApps.map(id => PLATFORMS[id]?.name).filter(Boolean).join(', ')}</div>
            </div>
            <button onClick={() => {
              if (editApps && myApps.length) save({ platforms: myApps })
              setEditApps(e => !e)
            }} disabled={editApps && !myApps.length} style={{ fontSize:12, color:'var(--teal)', background:'none', border:'1px solid var(--teal-light)', borderRadius:8, padding:'4px 10px', cursor:'pointer', fontWeight:500, flexShrink:0 }}>
              {editApps ? 'Save' : 'Edit'}
            </button>
          </div>
          {editApps && (
            <div style={{ marginTop:10 }}>
              {Object.entries(TYPE_LABEL).map(([type, label]) => {
                const apps = PLATFORM_LIST.filter(p => p.type === type)
                if (!apps.length) return null
                return (
                  <div key={type} style={{ marginBottom:8 }}>
                    <div style={{ fontSize:10, fontWeight:600, color:'var(--text-muted)', textTransform:'uppercase', letterSpacing:'0.04em', marginBottom:4 }}>{label}</div>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
                      {apps.map(p => {
                        const on = myApps.includes(p.id)
                        return (
                          <button key={p.id} onClick={() => setMyApps(list => on ? list.filter(x => x !== p.id) : [...list, p.id])}
                            style={{ padding:'5px 11px', borderRadius:20, fontSize:12, fontWeight:500, cursor:'pointer', border: on ? '2px solid #141414' : '1px solid var(--border)', background: on ? '#141414' : 'var(--surface)', color: on ? '#fff' : 'var(--text-secondary)' }}>
                            {on ? '✓ ' : ''}{p.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
              {!myApps.length && <div style={{ fontSize:11, color:'var(--coral)' }}>Pick at least one app</div>}
            </div>
          )}
        </div>

        {/* Weekly goal */}
        <div style={{ padding:'12px 14px', borderBottom:'1px solid var(--border)' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom: editGoal?10:0 }}>
            <div>
              <div style={{ fontSize:13, fontWeight:500 }}>Weekly goal</div>
              <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1 }}>${weeklyGoal.toLocaleString()} / week</div>
            </div>
            <button onClick={toggleGoalEdit} style={{ fontSize:12, color:'var(--teal)', background:'none', border:'1px solid var(--teal-light)', borderRadius:8, padding:'4px 10px', cursor:'pointer', fontWeight:500 }}>
              {editGoal?'Save':(saveNote||'Edit')}
            </button>
          </div>
          {editGoal&&(
            <div style={{ marginTop:8 }}>
              <input type="range" min={200} max={3000} step={50} value={weeklyGoal} onChange={e=>setWeeklyGoal(Number(e.target.value))} style={{ width:'100%', marginBottom:6 }}/>
              <div style={{ display:'flex', gap:6 }}>
                {[500,1000,1500,2000].map(g=><button key={g} onClick={()=>setWeeklyGoal(g)} style={{ flex:1, padding:'7px', borderRadius:8, border:'1px solid var(--border)', background:weeklyGoal===g?'#141414':'var(--surface)', color:weeklyGoal===g?'#fff':'var(--text-secondary)', fontSize:12, fontWeight:500, cursor:'pointer' }}>${g>=1000?`${g/1000}k`:g}</button>)}
              </div>
            </div>
          )}
        </div>

        {/* Home city — search any US city */}
        <div style={{ padding:'12px 14px', borderBottom:'1px solid var(--border)' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:13, fontWeight:500 }}>Home city</div>
              <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1 }}>{city} · used for your demand map</div>
            </div>
            <button onClick={()=>setEditCity(p=>!p)} style={{ fontSize:12, color:'var(--teal)', background:'none', border:'1px solid var(--teal-light)', borderRadius:8, padding:'4px 10px', cursor:'pointer', fontWeight:500 }}>
              {editCity?'Cancel':'Change'}
            </button>
          </div>
          {editCity && (
            <div style={{ marginTop:10, position:'relative' }}>
              <input
                value={citySearch}
                onChange={e=>handleCitySearch(e.target.value)}
                placeholder="Type any US city or town…"
                autoFocus
                style={{ width:'100%', padding:'10px 12px', borderRadius:10, border:'1px solid var(--border)', background:'var(--bg)', fontSize:14, color:'var(--text-primary)', outline:'none', fontFamily:'DM Sans,sans-serif' }}
              />
              {cityResults.length > 0 && (
                <div style={{ marginTop:6, border:'1px solid var(--border)', borderRadius:10, overflow:'hidden', background:'var(--surface)' }}>
                  {cityResults.map((c,i) => (
                    <div key={i} onClick={()=>selectCity(c)} style={{ padding:'10px 12px', fontSize:13, borderBottom: i<cityResults.length-1?'1px solid var(--border)':'none', cursor:'pointer', display:'flex', alignItems:'center', gap:8 }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--teal)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink:0 }}><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                      {c.label}
                    </div>
                  ))}
                </div>
              )}
              {citySearch.length >= 2 && cityResults.length === 0 && (
                <div style={{ marginTop:6, fontSize:12, color:'var(--text-muted)', padding:'4px 2px' }}>Searching…</div>
              )}
            </div>
          )}
        </div>

        {/* Notifications toggle */}
        <div style={{ padding:'12px 14px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:13, fontWeight:500 }}>In-app reminders</div>
            <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1 }}>Goal milestones, long-shift breaks, tax due dates</div>
          </div>
          <div onClick={()=>setNotifs(p=>!p)} style={{ width:44, height:24, borderRadius:12, background:notifications?'var(--teal)':'var(--gray-50)', border:`1px solid ${notifications?'var(--teal)':'var(--border)'}`, cursor:'pointer', position:'relative', transition:'all 0.2s' }}>
            <div style={{ position:'absolute', top:2, left:notifications?22:2, width:18, height:18, borderRadius:'50%', background:'#fff', transition:'left 0.2s', boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
          </div>
        </div>

        {/* Dark mode toggle */}
        <div style={{ padding:'12px 14px', borderBottom:'1px solid var(--border)', display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:13, fontWeight:500 }}>Dark mode</div>
            <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1 }}>Easier on the eyes for night shifts</div>
          </div>
          <div onClick={toggleDarkMode} style={{ width:44, height:24, borderRadius:12, background:darkMode?'var(--teal)':'var(--gray-50)', border:`1px solid ${darkMode?'var(--teal)':'var(--border)'}`, cursor:'pointer', position:'relative', transition:'all 0.2s' }}>
            <div style={{ position:'absolute', top:2, left:darkMode?22:2, width:18, height:18, borderRadius:'50%', background:'#fff', transition:'left 0.2s', boxShadow:'0 1px 3px rgba(0,0,0,0.2)' }}/>
          </div>
        </div>

        {/* Privacy */}
        <div onClick={() => onTabChange && onTabChange('privacy')} style={{ padding:'12px 14px', display:'flex', alignItems:'center', gap:10, cursor:'pointer' }}>
          <div style={{ flex:1 }}>
            <div style={{ fontSize:13, fontWeight:500 }}>Privacy & data</div>
            <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1 }}>Manage your data and permissions</div>
          </div>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
      </Card>

      {/* Achievements */}
      <SectionLabel>Achievements · {unlockedCount}/{achievements.length}</SectionLabel>
      <Card style={{ marginBottom:10, padding:'12px' }}>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr 1fr', gap:8 }}>
          {achievements.map(a => (
            <div key={a.id} title={a.desc} style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:4, padding:'8px 2px', borderRadius:10, background: a.unlocked?'var(--amber-light)':'var(--gray-50)', opacity: a.unlocked?1:0.45 }}>
              <div style={{ fontSize:22, filter: a.unlocked?'none':'grayscale(1)' }}>{a.emoji}</div>
              <div style={{ fontSize:9, fontWeight:600, color: a.unlocked?'var(--amber-dark)':'var(--text-muted)', textAlign:'center', lineHeight:1.2 }}>{a.label}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* Navigate to */}
      <SectionLabel>Navigate to</SectionLabel>
      <Card style={{ padding:0, overflow:'hidden', marginBottom:10 }}>
        {menuItems.map((item,i,arr)=>(
          <div key={item.label} onClick={()=>onTabChange&&onTabChange(item.tab)} style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 14px', borderBottom:i<arr.length-1?'1px solid var(--border)':'none', cursor:'pointer' }}>
            <div style={{ width:32, height:32, borderRadius:8, background:'var(--gray-50)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {item.icon==='chart-bar'&&<><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></>}
                {item.icon==='map'&&<><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"/><line x1="8" y1="2" x2="8" y2="18"/><line x1="16" y1="6" x2="16" y2="22"/></>}
                {item.icon==='receipt'&&<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/></>}
                {item.icon==='bell'&&<><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></>}
                {item.icon==='trophy'&&<><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></>}
              </svg>
            </div>
            <div style={{ flex:1 }}>
              <div style={{ fontSize:13, fontWeight:500 }}>{item.label}</div>
              <div style={{ fontSize:11, color:'var(--text-muted)', marginTop:1 }}>{item.sub}</div>
            </div>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </div>
        ))}
      </Card>

      <button onClick={onSignOut} style={{ width:'100%', background:'none', border:'1px solid var(--border)', borderRadius:12, padding:'12px', fontSize:14, fontWeight:500, color:'var(--coral)', cursor:'pointer', marginBottom:20 }}>
        Sign out
      </button>
    </div>
  )
}
