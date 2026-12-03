import { Route, Routes } from 'react-router'
import { Layout } from '@/components/Layout'
import { PagePlaceholder } from '@/components/PagePlaceholder'

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<PagePlaceholder title="Dashboard" />} />
        <Route path="inbox" element={<PagePlaceholder title="Inbox" />} />
        <Route path="inbox/:id" element={<PagePlaceholder title="Inbox" />} />
        <Route path="jobs" element={<PagePlaceholder title="Jobs" />} />
        <Route path="jobs/:id" element={<PagePlaceholder title="Jobs" />} />
        <Route path="settings" element={<PagePlaceholder title="Settings" />} />
        <Route path="*" element={<PagePlaceholder title="Page not found" />} />
      </Route>
    </Routes>
  )
}

export default App