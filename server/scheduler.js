import { processDue } from './messaging.js';

let messageTimer = null;

export function startScheduler() {
  const tick = () => {
    processDue().catch((error) => console.error('[tristan] Scheduler:', error.message));
  };
  setTimeout(tick, 1200);
  messageTimer = setInterval(tick, 4000);
}

export function stopScheduler() {
  if (messageTimer) {
    clearInterval(messageTimer);
    messageTimer = null;
  }
}