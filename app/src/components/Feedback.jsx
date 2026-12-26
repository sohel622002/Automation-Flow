import { useCallback, useMemo, useState } from 'react';
import { FeedbackContext } from '../lib/feedback';
import Button from './Button';
import Modal from './Modal';

// In-app messages and questions, in place of the browser's alert() and confirm().
export default function Feedback({ children }) {
  const [toasts, setToasts] = useState([]);
  const [question, setQuestion] = useState(null);

  const toast = useCallback((message, tone = 'ok') => {
    const id = Math.random();
    setToasts((all) => [...all, { id, message, tone }]);
    setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), tone === 'error' ? 7000 : 3000);
  }, []);
  const confirm = useCallback((options) => new Promise((resolve) => setQuestion({ ...options, resolve })), []);
  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  function answer(yes) {
    question.resolve(yes);
    setQuestion(null);
  }

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {question && (
        <Modal
          title={question.title}
          onClose={() => answer(false)}
          footer={
            <>
              <Button onClick={() => answer(false)}>Cancel</Button>
              <Button variant={question.danger ? 'destructive' : 'primary'} onClick={() => answer(true)}>
                {question.action}
              </Button>
            </>
          }
        >
          <p className="text-sm text-foreground-light">{question.body}</p>
        </Modal>
      )}
      <div className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-lg border px-4 py-2.5 text-sm font-medium shadow-lg ${
              t.tone === 'error'
                ? 'border-destructive-400 bg-destructive-200 text-destructive-600'
                : 'border-border-overlay bg-dialog text-foreground'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </FeedbackContext.Provider>
  );
}
