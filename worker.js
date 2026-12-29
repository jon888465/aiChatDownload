import { archiveDownload } from "./library";
chrome.action.onClicked.addListener((tab) =>
  chrome.tabs.create({
    url: chrome.runtime.getURL(
      tab.url?.startsWith("https://chatgpt.com/")
        ? "index.html?tab=" + tab.id
        : "viewer.html",
    ),
  }),
);
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (sender.origin !== "https://chatgpt.com" || msg.type !== "download")
    return;
  archiveDownload(msg.name, msg.raw).then(
    () => respond(true),
    () => respond(false),
  );
  return true;
});
