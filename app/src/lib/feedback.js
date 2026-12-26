import { createContext, useContext } from 'react';

// { toast(message, tone), confirm({ title, body, action, danger }) -> Promise<boolean> }
export const FeedbackContext = createContext(null);
export const useFeedback = () => useContext(FeedbackContext);
