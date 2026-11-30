import { Loader2 } from 'lucide-react';
import { BrowserRouter, HashRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthPage } from './pages/AuthPage';
import { DriveApp } from './pages/DriveApp';
import { SharedFolderPage } from './pages/SharedFolderPage';
import { IS_DEMO_SANDBOX } from './utils/env';

function MainRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 gap-2">
        <Loader2 size={24} className="animate-spin text-indigo-600 dark:text-indigo-400" />
        <span className="text-sm font-medium">Loading My Space...</span>
      </div>
    );
  }

  return user ? <DriveApp /> : <AuthPage />;
}

export default function App() {
  const Router = IS_DEMO_SANDBOX ? HashRouter : BrowserRouter;

  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <Routes>
            <Route path="/share/:token" element={<SharedFolderPage />} />
            <Route path="*" element={<MainRoute />} />
          </Routes>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}
