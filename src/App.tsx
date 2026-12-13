/**
 * SMART AI DESK (UyghurAI) — Thin Application Shell (< 60 lines)
 * Strictly handles top-level ErrorBoundary, state hook, layout shell, and page routing.
 */

import { reportUiError, useSmartDeskApp } from './hooks/useSmartDeskApp';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import { MainLayout } from './ui/layouts/MainLayout';
import { WorkspacePages } from './ui/layouts/WorkspacePages';

function SmartDeskShell() {
  const app = useSmartDeskApp();

  return (
    <MainLayout
      activePage={app.activePage}
      darkMode={app.settings.darkMode}
      busyMsg={app.settings.busyMsg}
      agentStages={app.settings.agentStages}
      lastEvent={app.settings.lastEvent}
      onSelectPage={app.setActivePage}
      onToggleTheme={() => void app.settings.toggleTheme()}
      onClearError={app.settings.clearLastEvent}
      onCancelBusy={app.settings.cancelActiveJob}
      onOpenCommandPalette={() => app.setCommandPaletteOpen(true)}
    >
      <WorkspacePages app={app} />
    </MainLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary onError={reportUiError}>
      <SmartDeskShell />
    </ErrorBoundary>
  );
}
