import { useEffect } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './lib/api.js';
import { ThemeProvider } from './lib/theme.jsx';
import { Spinner, ToastProvider } from './components/ui.jsx';
import { LogoMark } from './components/Logo.jsx';
import DashboardLayout from './components/DashboardLayout.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import NotFound from './pages/NotFound.jsx';
import Overview from './pages/Overview.jsx';
import Owner from './pages/Owner.jsx';
import Devices from './pages/Devices.jsx';
import SendMessage from './pages/SendMessage.jsx';
import Broadcast from './pages/Broadcast.jsx';
import Messages from './pages/Messages.jsx';
import Templates from './pages/Templates.jsx';
import Contacts from './pages/Contacts.jsx';
import AutoReply from './pages/AutoReply.jsx';
import ApiDocs from './pages/ApiDocs.jsx';
import Settings from './pages/Settings.jsx';
import Billing from './pages/Billing.jsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => (error?.status || 500) >= 500 && failureCount < 1,
    },
    mutations: {
      retry: false,
    },
  },
});

function FullPageLoader() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-ink-50">
      <LogoMark className="h-11 w-11 animate-pulse rounded-2xl" />
      <Spinner />
    </div>
  );
}

function Authenticated({ children }) {
  const location = useLocation();
  const { data, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: api.me,
    retry: false,
    staleTime: 60_000,
  });

  if (isLoading) return <FullPageLoader />;
  if (!data?.user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.querySelector(hash);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <ScrollToTop />
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route
                path="/app"
                element={
                  <Authenticated>
                    <DashboardLayout />
                  </Authenticated>
                }
              >
                <Route index element={<Overview />} />
                <Route path="owner" element={<Owner />} />
                <Route path="devices" element={<Devices />} />
                <Route path="send" element={<SendMessage />} />
                <Route path="broadcast" element={<Broadcast />} />
                <Route path="messages" element={<Messages />} />
                <Route path="templates" element={<Templates />} />
                <Route path="contacts" element={<Contacts />} />
                <Route path="autoreply" element={<AutoReply />} />
                <Route path="api" element={<ApiDocs />} />
                <Route path="billing" element={<Billing />} />
                <Route path="settings" element={<Settings />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}