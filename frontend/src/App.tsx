import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import Layout from './components/Layout'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import DashboardPage from './pages/DashboardPage'
import DocumentsPage from './pages/DocumentsPage'
import ProfilePage from './pages/ProfilePage'
import PlaceholderPage from './pages/PlaceholderPage'
import ActivityPage from './pages/ActivityPage'
import JudgmentUnderstandingPage from './pages/JudgmentUnderstandingPage'
import LegalEvidencePage from './pages/LegalEvidencePage'
import CaseComparisonPage from './pages/CaseComparisonPage'
import DocumentSourcePage from './pages/DocumentSourcePage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import VerifyEmailPage from './pages/VerifyEmailPage'

function Protected({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <main className="auth-loading" role="status">Restoring your secure session…</main>
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return <>{children}</>
}

const placeholders = [
  ['research-workspace', 'Research Workspace'],
  ['saved-research', 'Saved Research'],
  ['research-history', 'Research History'],
  ['judicial-intelligence', 'Judicial Intelligence'],
  ['research-assistant', 'Research Assistant'],
  ['scenario-analysis', 'Case Scenario Analysis'],
  ['mock-hearing', 'Mock Hearing'],
  ['advocacy-assistant', 'Persuasive Advocacy'],
] as const

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/documents/:documentId/paragraphs/:paragraphNumber" element={<DocumentSourcePage />} />
        <Route path="/activity" element={<ActivityPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/judgment-understanding" element={<JudgmentUnderstandingPage />} />
        <Route path="/legal-evidence" element={<LegalEvidencePage />} />
        <Route path="/case-comparison" element={<CaseComparisonPage />} />
        {placeholders.map(([slug, name]) => (
          <Route key={slug} path={`/${slug}`} element={<PlaceholderPage name={name} />} />
        ))}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return <AuthProvider><AppRoutes /></AuthProvider>
}
