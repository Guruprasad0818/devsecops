import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { Bell, Droplets, HeartPulse, Hospital, LayoutDashboard, LogOut, MapPin, Menu, ShieldCheck, UserRound, X } from 'lucide-react'
import './App.css'
import { api, clearSession, getSession, getToken, saveSession } from './api.js'

const bloodGroups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

function ProtectedRoute({ children, roles }) {
  const token = getToken()
  const session = getSession()
  if (!token || !session) return <Navigate to="/login" replace />
  if (roles && !roles.includes(session.role)) return <Navigate to="/dashboard" replace />
  return children
}

function Logo() { return <div className="brand"><span className="brand-mark"><Droplets size={21} fill="currentColor" /></span><span>Life<span>Link</span></span></div> }

function AppShell({ children }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const user = getSession()
  const signOut = () => { clearSession(); navigate('/login') }
  const initials = user?.name?.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'LL'
  return <div className="app-shell">
    <aside className={`sidebar ${open ? 'open' : ''}`}>
      <div className="sidebar-top"><Logo /><button className="icon-button close" onClick={() => setOpen(false)}><X size={20} /></button></div>
      <nav>
        <NavLink to="/dashboard"><LayoutDashboard size={18}/> Dashboard</NavLink>
        <NavLink to="/requests"><Droplets size={18}/> Blood Requests</NavLink>
        <NavLink to="/notifications"><Bell size={18}/> Notifications</NavLink>
        <NavLink to="/profile"><UserRound size={18}/> Profile</NavLink>
      </nav>
      <div className="sidebar-bottom"><div className="mini-profile"><span>{initials}</span><div><strong>{user?.name || 'LifeLink User'}</strong><small>{user?.role || 'Guest'}{user?.bloodGroup ? ` · ${user.bloodGroup}` : ''}</small></div></div><button className="signout" onClick={signOut}><LogOut size={17}/> Sign out</button></div>
    </aside>
    {open && <button className="backdrop" aria-label="Close menu" onClick={() => setOpen(false)} />}
    <main className="main-area"><header className="topbar"><button className="icon-button menu" onClick={() => setOpen(true)}><Menu size={22}/></button></header><div className="content">{children}</div></main>
  </div>
}

function Landing() {
  const navigate = useNavigate()
  return <div className="landing">
    <nav className="landing-nav"><Logo/><div><a href="#impact">Our impact</a><button className="btn ghost" onClick={() => navigate('/login')}>Sign in</button><button className="btn primary" onClick={() => navigate('/register')}>Join LifeLink</button></div></nav>
    <section className="hero-section"><div className="hero-copy"><span className="eyebrow"><span/> Every donation saves lives</span><h1>One drop can be<br/><em>someone's hope.</em></h1><p>Connect hospitals and registered donors through a secure, real-time blood network.</p><div className="hero-actions"><button className="btn primary large" onClick={() => navigate('/register')}>Become a donor <HeartPulse size={18}/></button><button className="btn outline large" onClick={() => navigate('/requests')}>View blood requests</button></div></div><div className="hero-art"><div className="blood-cell cell-one"/><div className="pulse-card"><span><HeartPulse size={24}/></span><div><strong>Lives protected</strong><small>Real-time community support</small></div></div></div></section>
    <section className="stats" id="impact"><div><strong>12.4K</strong><span>Registered donors</span></div><div><strong>248</strong><span>Partner hospitals</span></div><div><strong>3.8K</strong><span>Lives supported</span></div><div><strong>24/7</strong><span>Emergency network</span></div></section>
  </div>
}

function Auth({ mode }) {
  const navigate = useNavigate()
  const [role, setRole] = useState('donor')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const registering = mode === 'register'
  async function submit(event) {
    event.preventDefault()
    setError(''); setBusy(true)
    const data = Object.fromEntries(new FormData(event.currentTarget))
    try {
      const result = registering ? await api.register({ ...data, role }) : await api.login(data)
      saveSession(result.token, result.user); navigate('/dashboard')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return <div className="auth-page"><div className="auth-brand" onClick={() => navigate('/')}><Logo/></div><div className="auth-card"><div className="auth-heading"><span className="eyebrow">Secure access</span><h1>{registering ? 'Create your account' : 'Welcome back'}</h1><p>{registering ? 'Join the LifeLink network.' : 'Sign in to continue.'}</p></div>
    {registering && <div className="role-picker"><button type="button" className={role === 'donor' ? 'active' : ''} onClick={() => setRole('donor')}><UserRound size={19}/><span><strong>Blood donor</strong><small>Find matching requests</small></span></button><button type="button" className={role === 'hospital' ? 'active' : ''} onClick={() => setRole('hospital')}><Hospital size={19}/><span><strong>Hospital</strong><small>Create blood requests</small></span></button></div>}
    <form onSubmit={submit}>{registering && <label>Full name<input name="name" required minLength="2"/></label>}<label>Email address<input name="email" type="email" required/></label>{registering && <><label>Location<input name="location" required minLength="2"/></label>{role === 'donor' ? <label>Blood group<select name="bloodGroup" required defaultValue=""><option value="" disabled>Select blood group</option>{bloodGroups.map(group => <option key={group}>{group}</option>)}</select></label> : <label>Hospital name<input name="hospitalName" required/></label>}</>}    <label>Password<input name="password" type="password" required minLength="12"/></label>{error && <p className="auth-error">{error}</p>}<button className="btn primary full" disabled={busy}>{busy ? 'Please wait...' : registering ? 'Create account' : 'Sign in'} <ShieldCheck size={18}/></button></form>
  </div></div>
}

function RequestRows({ requests }) {
  return <div className="request-table"><div className="table-head"><span>Hospital</span><span>Blood</span><span>Location</span><span>Urgency</span></div>{requests.map(request => <div className="table-row" key={request.id}><div className="hospital"><span><Hospital size={17}/></span><strong>{request.hospitalName}</strong></div><strong className="blood-value">{request.bloodGroup}</strong><span className="location"><MapPin size={14}/> {request.location}</span><span className={`urgency ${request.urgency?.toLowerCase()}`}>{request.urgency}</span></div>)}</div>
}

function Dashboard() {
  const [profile, setProfile] = useState(getSession())
  const [requests, setRequests] = useState([])
  useEffect(() => { api.profile().then(data => setProfile(data.user)).catch(() => {}); api.requests({ active:'true' }).then(data => setRequests(data.requests)).catch(() => {}) }, [])
  if (!profile) return <AppShell><p>Loading profile...</p></AppShell>
  const initials = profile.name?.split(' ').map(p => p[0]).join('').slice(0,2).toUpperCase()
  return <AppShell><div className="page-heading"><div><span>{profile.role} dashboard</span><h1>Good day, {profile.name}</h1></div></div><div className="dashboard-grid"><section className="panel profile-card"><div className="profile-photo">{initials}<span/></div><div>{profile.bloodGroup && <span className="blood-tag">{profile.bloodGroup}</span>}<h2>{profile.name}</h2><p><MapPin size={15}/> {profile.location}</p></div></section><section className="panel stat-card"><span className="stat-icon red"><HeartPulse size={20}/></span><div><small>Active requests</small><strong>{requests.length}</strong><p>Community network</p></div></section></div><section className="panel requests-panel"><div className="panel-heading"><div><h2>Active blood requests</h2></div></div><RequestRows requests={requests.slice(0,5)}/></section></AppShell>
}

function RequestsPage() {
  const user = getSession()
  const [requests, setRequests] = useState([])
  const [responses, setResponses] = useState({})
  const [filter, setFilter] = useState('All')
  const [location, setLocation] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    api.requests({ active:'true' }).then(async data => {
      setRequests(data.requests)
      if (user?.role === 'hospital' || user?.role === 'admin') {
        const entries = await Promise.all(data.requests.map(async request => {
          try {
            const result = await api.requestResponses(request.id)
            return [request.id, result.responses]
          } catch {
            return [request.id, []]
          }
        }))
        setResponses(Object.fromEntries(entries))
      }
    }).catch(err => setError(err.message))
  }, [user?.role])
  const filtered = requests.filter(request => (filter === 'All' || request.bloodGroup === filter) && (!location || request.location.toLowerCase().includes(location.toLowerCase())))
  async function createRequest(event) {
    event.preventDefault(); setError('')
    const data = Object.fromEntries(new FormData(event.currentTarget)); data.units = Number(data.units)
    try { await api.createRequest(data); event.currentTarget.reset(); const result = await api.requests({ active:'true' }); setRequests(result.requests) } catch (err) { setError(err.message) }
  }
  async function updateStatus(requestId, status) {
    try {
      await api.updateRequestStatus(requestId, status)
      const result = await api.requests({ active:'true' })
      setRequests(result.requests)
    } catch (error) {
      setError(error.message)
    }
  }
  return <AppShell><div className="page-heading"><div><span>Network activity</span><h1>Blood requests</h1></div></div>{(user?.role === 'hospital' || user?.role === 'admin') && <form className="panel create-request" onSubmit={createRequest}><input name="hospitalName" required placeholder="Hospital name"/><select name="bloodGroup" required>{bloodGroups.map(group => <option key={group}>{group}</option>)}</select><input name="units" type="number" min="1" max="100" defaultValue="1" required/><input name="location" required placeholder="Location"/><select name="urgency"><option>Critical</option><option>Urgent</option><option>Moderate</option></select><button className="btn primary" type="submit">Create request</button></form>}<section className="filter-bar"><input value={location} onChange={e => setLocation(e.target.value)} placeholder="Search by location"/><select value={filter} onChange={e => setFilter(e.target.value)}><option>All</option>{bloodGroups.map(group => <option key={group}>{group}</option>)}</select></section>{error && <p className="auth-error">{error}</p>}<section className="panel requests-panel"><RequestRows requests={filtered}/>{(user?.role === 'hospital' || user?.role === 'admin') && filtered.map(request => <div className="panel" key={`responses-${request.id}`}><div className="panel-heading"><h2>Responses - {request.hospitalName}</h2><select value={request.status} onChange={event => updateStatus(request.id, event.target.value)}><option value="active">active</option><option value="fulfilled">fulfilled</option><option value="cancelled">cancelled</option></select></div>{(responses[request.id] || []).length ? responses[request.id].map(response => <p key={response.id}>{response.donorName} ({response.bloodGroup}) - {response.response}</p>) : <p>No donor responses yet</p>}</div>)}</section></AppShell>
}

function NotificationsPage() {
  const [notifications, setNotifications] = useState([])
  const [message, setMessage] = useState('')
  useEffect(() => { api.notifications().then(data => setNotifications(data.notifications)).catch(() => {}) }, [])
  async function respond(notificationId, response) {
    try {
      await api.respondToNotification(notificationId, response)
      setMessage(`You ${response === 'accepted' ? 'accepted' : 'declined'} the request`)
      const data = await api.notifications()
      setNotifications(data.notifications)
    } catch (error) {
      setMessage(error.message)
    }
  }
  return <AppShell><div className="page-heading"><div><span>Updates</span><h1>Notifications</h1></div></div>{message && <p className="auth-error">{message}</p>}<section className="notification-list">{notifications.length ? notifications.map(item => <article key={item.id}><span className="notification-icon urgent"><Droplets size={19}/></span><div><strong>{item.hospitalName} needs {item.bloodGroup} blood</strong><p>{item.location}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div>{getSession()?.role === 'donor' && <div><button className="btn primary" onClick={() => respond(item.id, 'accepted')}>Accept</button><button className="btn outline" onClick={() => respond(item.id, 'declined')}>Decline</button></div>}</article>) : <article><div><strong>No notifications yet</strong><p>Matching blood requests will appear here.</p></div></article>}</section></AppShell>
}

function ProfilePage() {
  const [profile, setProfile] = useState(getSession())
  useEffect(() => { api.profile().then(data => setProfile(data.user)).catch(() => {}) }, [])
  if (!profile) return <AppShell><p>Loading profile...</p></AppShell>
  return <AppShell><div className="page-heading"><div><span>Account</span><h1>User profile</h1></div></div><section className="panel profile-page"><div className="profile-banner"><div className="profile-photo large">{profile.name?.slice(0,2).toUpperCase()}<span/></div><div><h2>{profile.name}</h2><p>{profile.bloodGroup ? `${profile.bloodGroup} blood donor` : profile.role}</p></div></div><div className="profile-fields"><div><small>Email</small><strong>{profile.email}</strong></div><div><small>Location</small><strong>{profile.location}</strong></div><div><small>Account status</small><strong className="success-text">{profile.verified ? 'Verified' : 'Pending verification'}</strong></div></div></section></AppShell>
}

export default function LifeLink() {
  return <BrowserRouter><Routes>
    <Route path="/" element={<Landing/>}/>
    <Route path="/login" element={<Auth mode="login"/>}/>
    <Route path="/register" element={<Auth mode="register"/>}/>
    <Route path="/dashboard" element={<ProtectedRoute><Dashboard/></ProtectedRoute>}/>
    <Route path="/requests" element={<ProtectedRoute><RequestsPage/></ProtectedRoute>}/>
    <Route path="/notifications" element={<ProtectedRoute><NotificationsPage/></ProtectedRoute>}/>
    <Route path="/profile" element={<ProtectedRoute><ProfilePage/></ProtectedRoute>}/>
  </Routes></BrowserRouter>
}
