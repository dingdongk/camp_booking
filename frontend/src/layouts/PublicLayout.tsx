import { Outlet, useNavigate } from 'react-router-dom'
import { logout, useSession } from '../auth/session'
import { Brand, NavButton } from './NavButton'

const HOME: Record<'camper' | 'owner' | 'admin', string> = { camper: '/me', owner: '/owner', admin: '/admin' }

export default function PublicLayout() {
  const navigate = useNavigate()
  const user = useSession()

  async function handleLogOut() {
    await logout()
    navigate('/')
  }

  return (
    <>
      <header className="hdr">
        <Brand />
        <nav className="nav">
          <NavButton to="/">Home</NavButton>
          <NavButton to="/search">Find campsites</NavButton>
          <NavButton to="/map">Map</NavButton>
          <NavButton to="/chat">AI assistant</NavButton>
        </nav>
        <div className="right">
          {user ? (
            <>
              <span className="mut">{user.fullName}</span>
              <button className="btn s" onClick={() => navigate(HOME[user.role])}>My area</button>
              <button className="btn g s" onClick={handleLogOut}>Log out</button>
            </>
          ) : (
            <>
              <button className="btn s" onClick={() => navigate('/login')}>Log in</button>
              <button className="btn p s" onClick={() => navigate('/register')}>Sign up</button>
            </>
          )}
        </div>
      </header>
      <div className="body">
        <div className="main">
          <Outlet />
        </div>
      </div>
      <Footer />
    </>
  )
}

function Footer() {
  return (
    <footer className="ftr">
      <div className="cols">
        <div>
          <div className="brand" style={{ marginBottom: 12 }}><span className="mk">VC</span><span className="nm" style={{ color: '#fff' }}>VietCamp</span></div>
          <p>Vietnam's campsite directory and booking platform. Discover verified campsites, check real availability and send a booking request straight to the owner.</p>
        </div>
        <div>
          <h4>Discover</h4>
          <ul>
            <li><a className="ftrlinks" href="#top">Featured campsites</a></li>
            <li><a className="ftrlinks" href="#top">Popular destinations</a></li>
            <li><a className="ftrlinks" href="#top">Interactive map</a></li>
            <li><a className="ftrlinks" href="#top">AI assistant</a></li>
          </ul>
        </div>

        <div>
          <h4>Campsite owners</h4>
          <ul>
            <li><a className="ftrlinks" href="#top">List your campsite</a></li>
            <li><a className="ftrlinks" href="#top">Verification process</a></li>
            <li><a className="ftrlinks" href="#top">Availability &amp; capacity</a></li>
            <li><a className="ftrlinks" href="#top">Owner guidelines</a></li>
          </ul>
        </div>
        
        <div>
          <h4>Support</h4>
          <ul>
            <li><a className="ftrlinks" href="#top">Help centre</a></li>
            <li><a className="ftrlinks" href="#top">Camping safety</a></li>
            <li><a className="ftrlinks" href="#top">Report a listing</a></li>
            <li><a className="ftrlinks" href="#top">Terms &amp; privacy</a></li>
          </ul>
        </div>
      </div>
      
      <div className="bot">
        <span>© 2026 VietCamp - RMIT University Undergraduate Project Prototype</span>
        <span className="mla" style={{ marginLeft: 'auto' }}>Da Lat · Vung Tau · Ninh Binh · Ha Giang · Lam Dong · Binh Thuan</span>
      </div>
    </footer>
  )
}
