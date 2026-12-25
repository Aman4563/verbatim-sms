/** Another site. It calls the box, and it tells its own server whatever it hears. */
export const otherSite = (how: "opener" | "framer", url: string) => `<!doctype html>
  <title>Another site</title>
  ${how === "framer" ? `<iframe src="${url}" width="900" height="900"></iframe>` : "<button>Open</button>"}
  <script>
    addEventListener("message", ({ data }) => fetch("/heard?" + data));
    document.querySelector("button")?.addEventListener("click", () => {
      const page = open("${url}");
      setInterval(() => page.frames[0]?.postMessage("Is anybody there?", "*"), 100);
    });
  </script>`;
