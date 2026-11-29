// A module worker for the browser-mode sample test: answers every message in capitals.
self.addEventListener('message', (event: MessageEvent<unknown>) => {
  self.postMessage(String(event.data).toUpperCase());
});
