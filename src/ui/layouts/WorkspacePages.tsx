import type { SmartDeskAppState } from '../../hooks/useSmartDeskApp';
import { CommandPalette } from '../components/CommandPalette';
import { ChatPage } from '../pages/ChatPage';
import { DocumentPage } from '../pages/DocumentPage';
import { HomePage } from '../pages/HomePage';
import { LibraryPage } from '../pages/LibraryPage';
import { SettingsPage } from '../pages/SettingsPage';
import { StudyPage } from '../pages/StudyPage';

export interface WorkspacePagesProps {
  app: SmartDeskAppState;
}

/**
 * Pure presentation router mapping the active page key to its modular page view,
 * plus the global keyboard-first RTL Command Palette (`Ctrl+K` / `Cmd+K`).
 * Contains zero business logic, zero direct DB calls, and zero raw AI prompts.
 */
export function WorkspacePages({ app }: WorkspacePagesProps) {
  const { activePage, setActivePage, settings, docs, chat, study, pro } = app;
  const isBusy = Boolean(settings.busyMsg);

  const renderPage = () => {
    switch (activePage) {
      case 'home':
        return (
          <HomePage
            documents={docs.documents}
            stats={settings.stats}
            jobRuns={settings.jobRuns}
            srsDueCount={pro.srsStats.due_today}
            busy={isBusy}
            onQuickAsk={app.handleQuickAsk}
            onUploadAndOpen={app.handleUploadAndOpen}
            onImportSampleAndOpen={app.handleImportSampleAndOpen}
            onOpenAnalyzer={app.handleOpenAnalyzer}
            onOpenStudy={app.handleOpenStudyForDoc}
            onStartDailyReview={app.handleOpenDailyReview}
            onNavigate={setActivePage}
          />
        );

      case 'chat':
        return (
          <ChatPage
            conversations={chat.conversations}
            selectedConvId={chat.selectedConvId}
            messages={chat.messages}
            chatInput={chat.chatInput}
            busy={isBusy}
            onSelectConversation={chat.setSelectedConvId}
            onCreateConversation={() => chat.createConversation()}
            onDeleteConversation={chat.deleteConversation}
            onChangeInput={chat.setChatInput}
            onSendMessage={() => chat.sendMessage()}
            onExportMarkdown={chat.exportCurrentConversation}
            onJumpToReference={app.handleJumpToSource}
          />
        );

      case 'library':
        return (
          <LibraryPage
            documents={docs.documents}
            docSearch={docs.docSearch}
            uploadNotice={docs.uploadNotice}
            viewMode={app.libraryMode}
            compareDocIds={pro.compareDocIds}
            compareFocusQuestion={pro.compareFocusQuestion}
            comparisonResult={pro.comparisonResult}
            busy={isBusy}
            onChangeViewMode={app.setLibraryMode}
            onSearch={docs.searchDocuments}
            onUploadFiles={async (files) => {
              await docs.uploadFiles(files);
            }}
            onImportSample={async () => {
              await docs.importSample();
            }}
            onOpenAnalyzer={app.handleOpenAnalyzer}
            onOpenStudyForDoc={(docId) => app.handleOpenStudyForDoc(docId)}
            onDeleteDoc={docs.deleteDocument}
            onDismissNotice={() => docs.setUploadNotice(null)}
            onToggleCompareDocId={pro.toggleCompareDocId}
            onChangeCompareFocus={pro.setCompareFocusQuestion}
            onRunCompare={() => pro.runCompareDocs()}
            onExportComparisonHtml={pro.exportComparisonHtml}
            onJumpToReference={app.handleJumpToSource}
          />
        );

      case 'document':
        return (
          <DocumentPage
            documents={docs.documents}
            selectedDocId={docs.selectedDocId}
            activeDoc={docs.activeDoc}
            docChunks={docs.docChunks}
            activeChunk={docs.activeChunk}
            activeChunkIndex={docs.activeChunkIndex}
            highlightedChunkId={docs.highlightedChunkId}
            mobileReaderOpen={docs.mobileReaderOpen}
            localChunkQuery={docs.localChunkQuery}
            docQuestion={docs.docQuestion}
            groundedResult={docs.groundedResult}
            busy={isBusy}
            onSelectDoc={docs.setSelectedDocId}
            onSearchChunks={docs.searchChunksLocally}
            onSelectChunkIndex={docs.setActiveChunkIndex}
            onSetMobileReaderOpen={docs.setMobileReaderOpen}
            onChangeQuestion={docs.setDocQuestion}
            onAskDocument={() => docs.askDocument()}
            onJumpToReference={docs.jumpToCitation}
            onOpenStudyForDoc={(docId, autoTask) => app.handleOpenStudyForDoc(docId, autoTask)}
            onUploadFiles={async (files) => {
              await docs.uploadFiles(files);
            }}
            onImportSample={async () => {
              await docs.importSample();
            }}
            onSaveAnswerNote={app.handleSaveGroundedAnswerNote}
            onExportAnswer={docs.exportGroundedAnswer}
            onExportAnswerHtml={() => {
              if (docs.groundedResult) {
                pro.exportQaHtml(
                  docs.docQuestion || 'مەنبەلىك سوئال-جاۋاب',
                  docs.groundedResult,
                  docs.activeDoc?.title,
                );
              }
            }}
          />
        );

      case 'study':
        return (
          <StudyPage
            activeTab={app.studyTab}
            darkMode={settings.darkMode}
            documents={docs.documents}
            studyDocId={study.studyDocId}
            studyCustomText={study.studyCustomText}
            studyTargetLang={study.studyTargetLang}
            studyOutput={study.studyOutput}
            quizItems={study.quizItems}
            quizAnswers={study.quizAnswers}
            flashcards={study.flashcards}
            keyPoints={study.keyPoints}
            studySources={study.studySources}
            studyQualityReport={study.studyQualityReport}
            notes={study.notes}
            studySessions={study.studySessions}
            noteTitle={study.noteTitle}
            noteContent={study.noteContent}
            mindMap={pro.mindMapResult}
            mindMapTopic={pro.mindMapTopic}
            dueCards={pro.dueCards}
            srsStats={pro.srsStats}
            busy={isBusy}
            onChangeTab={app.setStudyTab}
            onSelectStudyDoc={study.setStudyDocId}
            onChangeCustomText={study.setStudyCustomText}
            onChangeTargetLang={study.setStudyTargetLang}
            onRunStudyTask={(kind) => study.runStudyTask(kind)}
            onRunOneClickStudyPack={() => study.runOneClickStudyPack()}
            onSelectQuizAnswer={app.handleSelectQuizAnswer}
            onResetQuizAnswers={study.resetQuizAnswers}
            onChangeNoteTitle={study.setNoteTitle}
            onChangeNoteContent={study.setNoteContent}
            onSaveNote={study.saveNote}
            onDeleteNote={study.deleteNote}
            onOpenNote={study.openNoteInViewer}
            onOpenSession={study.openSessionInViewer}
            onDeleteSession={study.deleteStudySession}
            onExportOutput={study.exportStudyOutput}
            onExportStudyHtml={() => {
              const activeTitle =
                docs.documents.find((d) => d.id === study.studyDocId)?.title ?? 'ئۆگىنىش يېتەكچىسى';
              pro.exportStudyHtml({
                title: activeTitle,
                summary: study.studyOutput,
                quizItems: study.quizItems,
                flashcards: study.flashcards,
                keyPoints: study.keyPoints,
                sources: study.studySources,
              });
            }}
            onChangeMindMapTopic={pro.setMindMapTopic}
            onGenerateMindMap={() =>
              pro.runGenerateMindMap({
                docId: study.studyDocId,
                topic: pro.mindMapTopic,
              })
            }
            onExportMindMapHtml={pro.exportMindMapHtml}
            onReviewSrsCard={pro.reviewSrsCard}
            onDeleteSrsCard={pro.deleteSrsCard}
            previewNextInterval={pro.previewNextInterval}
            onJumpToReference={app.handleJumpToSource}
          />
        );

      case 'settings':
        return (
          <SettingsPage
            activeTab={app.settingsTab}
            darkMode={settings.darkMode}
            defaultLang={settings.defaultLang}
            geminiModel={settings.geminiModel}
            metrics={settings.metrics}
            glossaryTerms={pro.glossaryTerms}
            glossaryQuery={pro.glossaryQuery}
            customFont={settings.customFont}
            fontError={settings.fontError}
            connectionTest={settings.connectionTest}
            testingConnection={settings.testingConnection}
            onChangeTab={app.setSettingsTab}
            onToggleTheme={settings.toggleTheme}
            onChangeDefaultLang={settings.updateDefaultLang}
            onSaveGeminiModel={settings.saveGeminiModel}
            onTestConnection={settings.testApiConnection}
            onUploadCustomFont={settings.uploadCustomFont}
            onResetCustomFont={settings.resetCustomFont}
            onReloadDemoPack={app.handleReloadDemoPack}
            onClearDemoPack={app.handleClearDemoPack}
            onExportBackup={settings.exportBackup}
            onImportBackup={app.handleImportBackup}
            onWipeAll={app.handleWipeAll}
            onSearchGlossary={pro.searchGlossary}
            onSaveGlossaryTerm={pro.saveGlossaryTerm}
            onDeleteGlossaryTerm={pro.deleteGlossaryTerm}
            onExportGlossaryJson={pro.exportGlossaryJson}
            onImportGlossaryJson={pro.importGlossaryJson}
          />
        );
    }
  };

  return (
    <>
      {renderPage()}
      <CommandPalette
        open={app.commandPaletteOpen}
        darkMode={settings.darkMode}
        documents={docs.documents}
        srsDueCount={pro.srsStats.due_today}
        glossaryCount={pro.glossaryTerms.length}
        onClose={() => app.setCommandPaletteOpen(false)}
        onNavigate={setActivePage}
        onOpenDocument={app.handleOpenAnalyzer}
        onNewChat={() => void app.handleStartNewChat()}
        onToggleTheme={() => void settings.toggleTheme()}
        onExportBackup={() => void settings.exportBackup(false)}
        onStartDailyReview={app.handleOpenDailyReview}
        onOpenGlossary={app.handleOpenGlossary}
        onOpenCompareDocs={app.handleOpenCompareDocs}
        onOpenMindMap={() => app.handleOpenStudyForDoc(docs.selectedDocId, 'mindmap')}
      />
    </>
  );
}
