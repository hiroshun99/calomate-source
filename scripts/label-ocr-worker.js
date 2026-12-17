// Classic worker, isolated from the page. Tesseract.js 7.0.0 can send a
// rejection during language initialization without returning a Worker handle
// to the caller. End this single-use worker after forwarding that rejection.
const send = self.postMessage.bind(self);
self.postMessage = (message, ...args) => {
  send(message, ...args);
  if (message?.status === "reject") self.close();
};
// Same limit as the caller, including a stalled initialization.
self.setTimeout(() => self.close(), 60_000);
try {
  self.importScripts("./worker.min.js");
} catch {
  // Reply to the queued first job in the same format as a failed core load.
  self.onmessage = ({ data: { workerId, jobId, action } }) => {
    self.postMessage({ workerId, jobId, action, status: "reject", data: "OCR unavailable" });
  };
}
