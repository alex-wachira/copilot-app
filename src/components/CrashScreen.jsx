// What drivers see if a screen crashes — instead of a blank white page
export default function CrashScreen({ resetError }) {
  return (
    <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', padding:24, background:'var(--bg, #111)', color:'var(--text-primary, #fff)', fontFamily:'DM Sans, sans-serif' }}>
      <div style={{ maxWidth:340, textAlign:'center' }}>
        <div style={{ fontSize:44, marginBottom:12 }}>🛠️</div>
        <div style={{ fontSize:20, fontWeight:600, marginBottom:8 }}>Something went wrong</div>
        <div style={{ fontSize:14, lineHeight:1.55, color:'var(--text-muted, #999)', marginBottom:20 }}>
          We've been notified automatically. Your logged shifts are safe on this device.
        </div>
        <button
          onClick={() => { resetError?.(); window.location.href = '/' }}
          style={{ width:'100%', padding:'13px', borderRadius:12, border:'none', background:'#EF9F27', color:'#141414', fontSize:15, fontWeight:700, cursor:'pointer' }}>
          Tap to reload
        </button>
      </div>
    </div>
  )
}

// Hidden test: open /?crashtest=1 to make sure the alarm works
export function CrashTest() {
  if (new URLSearchParams(window.location.search).get('crashtest') === '1') {
    throw new Error('Co-Pilot crash test — if you see this in Sentry, the alarm works')
  }
  return null
}
