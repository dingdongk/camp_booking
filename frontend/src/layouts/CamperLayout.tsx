import { Outlet } from 'react-router-dom'
import SiteHeader from './SiteHeader'

export default function CamperLayout() {
  return (
    <>
      <SiteHeader />
      <div className="body">
        <div className="main">
          <Outlet />
        </div>
      </div>
    </>
  )
}
