import { Outlet, ScrollRestoration } from 'react-router-dom'
import { ChatWidget } from '../components/chat/ChatWidget'
import { FeedbackProvider } from '../components/ui/Feedback'

export default function AppShell() {
  return (
    <div className="vc">
      <FeedbackProvider>
        <Outlet />
        <ChatWidget />
      </FeedbackProvider>
      <ScrollRestoration />
    </div>
  )
}
