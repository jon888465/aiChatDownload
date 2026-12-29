import mermaid from "mermaid";
mermaid.initialize({
  startOnLoad: false,
  securityLevel: "strict",
  htmlLabels: false,
  maxEdges: 250,
  maxTextSize: 16000,
});
self.onmessage = async ({ data }) => {
  try {
    if (
      data.length > 16000 ||
      /%%\s*\{|^\s*---|\bclick\s|<\/?(?:script|iframe|image|foreignObject)|https?:|data:|javascript:/im.test(
        data,
      )
    )
      throw Error();
    const { svg } = await mermaid.render("diagram", data);
    self.postMessage(svg);
  } catch {
    self.postMessage(null);
  }
};
