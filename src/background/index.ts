import { ScoreRequest } from '../shared/types';
import { handleScoreRequest } from './scorer';

const BADGE: Record<string, string> = {
  'no-key': 'key',
  budget: '$',
  'circuit-open': '!',
  'api-error': '!',
};

chrome.runtime.onMessage.addListener((message: ScoreRequest, _sender, sendResponse) => {
  if (message?.kind !== 'score') return;
  void handleScoreRequest(message).then((res) => {
    Promise.resolve(chrome.action.setBadgeText({ text: res.ok ? '' : BADGE[res.error] })).catch(() => {});
    sendResponse(res);
  });
  return true; // keep the message channel open for the async response
});
