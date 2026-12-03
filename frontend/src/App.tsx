import { Route, Routes } from "react-router";
import { Layout } from "@/components/Layout";
import { PagePlaceholder } from "@/components/PagePlaceholder";
import { InboxPage } from "@/pages/InboxPage";
import { EmailPage } from "@/pages/EmailPage";
import { JobsPage } from "@/pages/JobsPage";
import { JobDetailPage } from "@/pages/JobDetailPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { SettingsPage } from "@/pages/SettingsPage";

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="inbox" element={<InboxPage />}>
          <Route index element={<PagePlaceholder title="Select an email" />} />
          <Route path=":id" element={<EmailPage />} />
        </Route>
        <Route path="jobs" element={<JobsPage />} />
        <Route path="jobs/:id" element={<JobDetailPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<PagePlaceholder title="Page not found" />} />
      </Route>
    </Routes>
  );
}

export default App;
