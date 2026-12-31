import React, { useState } from 'react';
import { Check, HelpCircle, Loader2, Send, X } from 'lucide-react';
import { COPY } from '../i18n';
import type { AppTab, GuideAction, UiLang } from '../types';

interface UsageGuideDrawerProps {
  open: boolean;
  uiLang: UiLang;
  currentTab: AppTab;
  onClose: () => void;
  onExecuteAction: (action: GuideAction) => void;
}

interface GuideResponse {
  explanation: string;
  steps: string[];
  proposedAction: GuideAction;
}

export const UsageGuideDrawer: React.FC<UsageGuideDrawerProps> = ({
  open,
  uiLang,
  currentTab,
  onClose,
  onExecuteAction,
}) => {
  const t = COPY[uiLang].guide;
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<GuideResponse | null>(null);
  const [executed, setExecuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const askGuide = async (q: string) => {
    if (!q.trim()) return;
    setQuestion(q);
    setLoading(true);
    setError(null);
    setExecuted(false);
    try {
      const res = await fetch('/api/guide/help', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, currentTab, uiLang }),
      });
      const data = (await res.json()) as GuideResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load help.');
      setAnswer(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Help error.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F1F17]/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-[#D9E8DF] max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6F0EA] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <HelpCircle className="w-5 h-5 text-green-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-bold text-[#0F1F17]">{t.title}</h2>
              <p className="text-xs sm:text-sm text-[#3F594A] mt-0.5">{t.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#4D6859] hover:bg-[#F0F7F3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-1 gap-2">
            {t.quickQuestions.map((q, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => void askGuide(q)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#D9E8DF] bg-[#F7FAF8] hover:border-green-700 hover:bg-white text-start text-sm text-[#0F1F17] transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          {loading && (
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-green-900 text-sm flex items-center gap-2.5">
              <Loader2 className="w-4 h-4 animate-spin text-green-700" />
              <span>{t.asking}</span>
            </div>
          )}

          {error && <p className="text-sm text-rose-700">{error}</p>}

          {answer && !loading && (
            <div className="p-4 rounded-2xl bg-[#F7FAF8] border border-[#D9E8DF] space-y-3.5">
              <p className="text-sm sm:text-base text-[#0F1F17] leading-relaxed">{answer.explanation}</p>

              {answer.steps.length > 0 && (
                <ol className="space-y-1.5 text-sm text-[#2A4235] list-decimal list-inside">
                  {answer.steps.map((step, idx) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
              )}

              {answer.proposedAction && answer.proposedAction.actionType !== 'none' && (
                <div className="pt-2 border-t border-[#D9E8DF]">
                  {executed ? (
                    <div className="flex items-center gap-2 text-sm font-semibold text-green-800">
                      <Check className="w-4 h-4" />
                      <span>{t.executedMsg}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onExecuteAction(answer.proposedAction);
                        setExecuted(true);
                        setTimeout(() => onClose(), 450);
                      }}
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800 transition-colors"
                    >
                      {answer.proposedAction.label || t.approveActionBtn}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askGuide(question);
          }}
          className="p-4 border-t border-[#E6F0EA] bg-[#F7FAF8] flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={t.placeholder}
            className="flex-1 min-h-[46px] px-3.5 py-2 rounded-xl border border-[#D9E8DF] bg-white text-sm text-[#0F1F17] focus:outline-none focus:border-green-700"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="min-h-[46px] px-4 py-2 rounded-xl bg-green-700 text-white font-semibold text-sm hover:bg-green-800 disabled:opacity-45 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{t.askBtn}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
