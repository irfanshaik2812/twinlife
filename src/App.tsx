import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './contexts/ThemeContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { HealthDataProvider } from './contexts/HealthDataContext';
import { VoiceProvider } from './contexts/VoiceContext';
import { AppShell } from './components/layout/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { ProfileSetupPage } from './pages/ProfileSetupPage';
import { DeviceConnectionPage } from './pages/DeviceConnectionPage';
import { DashboardPage } from './pages/DashboardPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { DigitalTwinPage } from './pages/DigitalTwinPage';
import { TimeTravelPage } from './pages/TimeTravelPage';
import { ExperimentLabPage } from './pages/ExperimentLabPage';
import { AiInsightsPage } from './pages/AiInsightsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#070B14]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <HealthDataProvider>
          <BrowserRouter>
            <VoiceProvider>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth" element={<AuthPage />} />

              <Route
                path="/onboarding/profile"
                element={
                  <ProtectedRoute>
                    <ProfileSetupPage isOnboarding />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/onboarding/devices"
                element={
                  <ProtectedRoute>
                    <DeviceConnectionPage isOnboarding />
                  </ProtectedRoute>
                }
              />

              <Route
                element={
                  <ProtectedRoute>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/assistant" element={<AiAssistantPage />} />
                <Route path="/digital-twin" element={<DigitalTwinPage />} />
                <Route path="/time-travel" element={<TimeTravelPage />} />
                <Route path="/experiments" element={<ExperimentLabPage />} />
                <Route path="/insights" element={<AiInsightsPage />} />
                <Route path="/devices" element={<DeviceConnectionPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profile" element={<ProfileSetupPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </VoiceProvider>
          </BrowserRouter>
        </HealthDataProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
