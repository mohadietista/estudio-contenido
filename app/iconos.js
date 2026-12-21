// Iconos de la interfaz (trazo, sin emojis). Salen de la app Panel (referencia-panel/index.html) y se añaden los que faltaban.
// Sin peticiones a terceros: todo va en el código.
export const UI = {
 "chat": "<path d=\"M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z\"/>",
 "home": "<path d=\"M3 10.5 12 3l9 7.5\"/><path d=\"M5 9.5V20h14V9.5\"/><path d=\"M10 20v-6h4v6\"/>",
 "board": "<rect x=\"3\" y=\"4\" width=\"5\" height=\"16\" rx=\"1.5\"/><rect x=\"10\" y=\"4\" width=\"5\" height=\"11\" rx=\"1.5\"/><rect x=\"17\" y=\"4\" width=\"4\" height=\"7\" rx=\"1.5\"/>",
 "plus": "<path d=\"M12 5v14M5 12h14\"/>",
 "gear": "<path d=\"M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1\"/><circle cx=\"15\" cy=\"6\" r=\"2\"/><circle cx=\"9\" cy=\"12\" r=\"2\"/><circle cx=\"17\" cy=\"18\" r=\"2\"/>",
 "refresh": "<path d=\"M20 11a8 8 0 1 0-2.3 5.7\"/><path d=\"M20 4v7h-7\"/>",
 "back": "<path d=\"M15 5l-7 7 7 7\"/>",
 "archive": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"4\" rx=\"1\"/><path d=\"M5 8v11h14V8\"/><path d=\"M10 12h4\"/>",
 "chart": "<path d=\"M4 20V10\"/><path d=\"M10 20V4\"/><path d=\"M16 20v-7\"/><path d=\"M21 20H3\"/>",
 "trash": "<path d=\"M4 7h16\"/><path d=\"M10 11v6M14 11v6\"/><path d=\"M6 7l1 13h10l1-13\"/><path d=\"M9 7V4h6v3\"/>",
 "edit": "<path d=\"M4 20h4L19 9l-4-4L4 16v4z\"/><path d=\"M13.5 6.5l4 4\"/>",
 "cal": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"15\" rx=\"2.5\"/><path d=\"M3.5 10h17M8 3v4M16 3v4\"/>",
 "check": "<path d=\"M5 12.5l4.5 4.5L19 7.5\"/>",
 "clock": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3 2\"/>",
 "play": "<path d=\"M8 5.5v13l10-6.5z\"/>",
 "link": "<path d=\"M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1\"/><path d=\"M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1\"/>",
 "info": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 11v5M12 8h.01\"/>",
 "list": "<path d=\"M9 6h11M9 12h11M9 18h11\"/><circle cx=\"4.5\" cy=\"6\" r=\"1.1\" fill=\"currentColor\"/><circle cx=\"4.5\" cy=\"12\" r=\"1.1\" fill=\"currentColor\"/><circle cx=\"4.5\" cy=\"18\" r=\"1.1\" fill=\"currentColor\"/>",
 "file": "<path d=\"M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z\"/><path d=\"M14 3v5h5\"/>",
 "sun": "<circle cx=\"12\" cy=\"12\" r=\"4\"/><path d=\"M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4\"/>",
 "moon": "<path d=\"M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z\"/>",
 "auto": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"12\" rx=\"2\"/><path d=\"M8 20h8M12 16v4\"/>",
 "download": "<path d=\"M12 4v11M7 10l5 5 5-5\"/><path d=\"M5 20h14\"/>",
 "down": "<path d=\"M7 10l5 5 5-5\"/>",
 "search": "<circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"M20 20l-4.2-4.2\"/>",
 "target": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><circle cx=\"12\" cy=\"12\" r=\"4\"/><circle cx=\"12\" cy=\"12\" r=\".9\" fill=\"currentColor\"/>",
 "undo": "<path d=\"M9 14L4 9l5-5\"/><path d=\"M4 9h11a5 5 0 0 1 0 10h-3\"/>",
 "status": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 3.5a8.5 8.5 0 0 1 0 17z\" fill=\"currentColor\" stroke=\"none\"/>",
 "users": "<circle cx=\"9\" cy=\"8\" r=\"3.2\"/><path d=\"M3.5 19a5.5 5.5 0 0 1 11 0\"/><circle cx=\"17\" cy=\"9\" r=\"2.6\"/><path d=\"M15.5 14.2A4.6 4.6 0 0 1 21 18.5\"/>",
 "inbox": "<path d=\"M4 13.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4.5\"/><path d=\"M4 13.5L6.5 5h11l2.5 8.5h-5a3 3 0 0 1-6 0z\"/>",
 "upload": "<path d=\"M12 16V5M7 10l5-5 5 5\"/><path d=\"M5 20h14\"/>",
 "film": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14\" rx=\"2.5\"/><path d=\"M8 5v14M16 5v14M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5\"/>",
 "send": "<path d=\"M4 12l16-8-6 16-2.5-6.5z\"/><path d=\"M11.5 13.5L20 4\"/>",
 "logout": "<path d=\"M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4\"/><path d=\"M10 8l-4 4 4 4M6 12h10\"/>",
 "x": "<path d=\"M6 6l12 12M18 6L6 18\"/>",
 "left": "<path d=\"M15 5l-7 7 7 7\"/>",
 "right": "<path d=\"M9 5l7 7-7 7\"/>",
 "flag": "<path d=\"M5 21V4\"/><path d=\"M5 4h11l-2 4 2 4H5\"/>",
 "user": "<circle cx=\"12\" cy=\"8\" r=\"3.5\"/><path d=\"M5 20a7 7 0 0 1 14 0\"/>",
 "spark": "<path d=\"M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8z\"/>",
 "eye": "<path d=\"M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
 "lock": "<rect x=\"5\" y=\"10.5\" width=\"14\" height=\"10\" rx=\"2\"/><path d=\"M8 10.5V7.5a4 4 0 0 1 8 0v3\"/>",
 "folder": "<path d=\"M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z\"/>",
 "bulb": "<path d=\"M9 18h6M10 21h4\"/><path d=\"M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z\"/>"
};
export const ico = (n, extra = "") => `<svg class="ui${extra ? " " + extra : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UI[n] || ""}</svg>`;
// Iconos de red (SVG propios de la Panel)
export const RED_SVG = {
 "youtube": "<rect x=\".75\" y=\".75\" width=\"22.5\" height=\"22.5\" rx=\"6.5\" fill=\"#fff\" stroke=\"rgba(15,27,38,.10)\" stroke-width=\"1\"/><rect x=\"4.5\" y=\"7.2\" width=\"15\" height=\"9.6\" rx=\"3\" fill=\"#FF0033\"/><path d=\"M10.6 9.6l4 2.4-4 2.4z\" fill=\"#fff\"/>",
 "shorts": "<rect x=\".75\" y=\".75\" width=\"22.5\" height=\"22.5\" rx=\"6.5\" fill=\"#fff\" stroke=\"rgba(15,27,38,.10)\" stroke-width=\"1\"/><path d=\"M14.6 4.6c1.6-.9 3.6-.3 4.4 1.3.9 1.6.3 3.5-1.3 4.4l-1.2.7c1 .1 2 .7 2.5 1.6.9 1.6.3 3.5-1.3 4.4l-6.3 3.5c-1.6.9-3.6.3-4.4-1.3-.9-1.6-.3-3.5 1.3-4.4l1.2-.7c-1-.1-2-.7-2.5-1.6-.9-1.6-.3-3.5 1.3-4.4z\" fill=\"#FF0033\"/><path d=\"M10.4 9.7l4.2 2.3-4.2 2.3z\" fill=\"#fff\"/>",
 "instagram": "<rect x=\".75\" y=\".75\" width=\"22.5\" height=\"22.5\" rx=\"6.5\" fill=\"#fff\" stroke=\"rgba(15,27,38,.10)\" stroke-width=\"1\"/><rect x=\"5.3\" y=\"5.3\" width=\"13.4\" height=\"13.4\" rx=\"4.2\" fill=\"none\" stroke=\"#E1306C\" stroke-width=\"1.9\"/><circle cx=\"12\" cy=\"12\" r=\"3.1\" fill=\"none\" stroke=\"#E1306C\" stroke-width=\"1.9\"/><circle cx=\"15.9\" cy=\"8.1\" r=\"1.05\" fill=\"#E1306C\"/>",
 "tiktok": "<rect x=\".75\" y=\".75\" width=\"22.5\" height=\"22.5\" rx=\"6.5\" fill=\"#fff\" stroke=\"rgba(15,27,38,.10)\" stroke-width=\"1\"/><path d=\"M13.3 5.5h2.2c.2 1.5 1.2 2.6 2.7 2.8v2.2c-1 0-2-.3-2.7-.8v4.6a4 4 0 1 1-4-4h.4v2.2h-.4a1.8 1.8 0 1 0 1.8 1.8z\" fill=\"#111\"/>"
};
export const redIco = r => RED_SVG[r] ? `<i class="ic" title="${r}"><svg viewBox="0 0 24 24" aria-hidden="true">${RED_SVG[r]}</svg></i>` : "";
