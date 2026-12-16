"""Baut header.svg (README) und social-preview.svg (GitHub-Vorschaubild) im Stil HUD Gold.

Schriften (Teko, IBM Plex Mono, OFL) werden als data:-URI eingebettet, weil GitHub
SVGs im README als Bild zeigt und dort keine fremden Schriften lädt.
Das PNG für die Repo-Settings entsteht aus social-preview.svg per Browser-Screenshot (1280x640).
Aufruf: python docs/assets/build.py
"""
import base64
import pathlib

HERE = pathlib.Path(__file__).parent
TOOLS = 23  # Anzahl der Tools, siehe README.md

BG, BG2, SOFT, DIM = "#0b0a08", "#12100c", "#c9bfa8", "#8a806a"
GOLD, GOLD_DIM, BP = "#e3b25a", "#8a7a54", "#5ab0ff"


def fonts() -> str:
    out = []
    for fam, file, wght in (("Teko", "teko-latin-wght.woff2", "300 700"),
                            ("Plex Mono", "ibm-plex-mono-latin-400.woff2", "400")):
        data = base64.b64encode((HERE / "fonts" / file).read_bytes()).decode()
        out.append(f"@font-face{{font-family:'{fam}';font-weight:{wght};"
                   f"src:url(data:font/woff2;base64,{data}) format('woff2')}}")
    return "".join(out)


def frame(w: int, h: int, animated: bool) -> str:
    anim = ""
    if animated:
        anim = (".scan{animation:scan 8s linear infinite}"
                f"@keyframes scan{{from{{transform:translateY(-20px)}}to{{transform:translateY({h + 20}px)}}}}"
                ".flow{stroke-dasharray:6 6;animation:flow 1.2s linear infinite}"
                "@keyframes flow{to{stroke-dashoffset:-12}}"
                "@media (prefers-reduced-motion:reduce){.scan,.flow{animation:none}.scan{display:none}}")
    return f"""<style>
{fonts()}
.mono{{font-family:'Plex Mono',ui-monospace,Consolas,monospace}}
.disp{{font-family:'Teko','Arial Narrow',sans-serif}}
.dim{{fill:{DIM}}}.soft{{fill:{SOFT}}}.gold{{fill:{GOLD}}}
{anim}
</style>
<defs>
  <pattern id="g" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="{GOLD}" stroke-opacity=".06"/></pattern>
  <linearGradient id="sl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{GOLD}" stop-opacity="0"/><stop offset="1" stop-color="{GOLD}" stop-opacity=".16"/></linearGradient>
  <clipPath id="fr"><rect width="{w}" height="{h}" rx="10"/></clipPath>
  <marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="{GOLD}"/></marker>
</defs>
<g clip-path="url(#fr)">
  <rect width="{w}" height="{h}" fill="{BG}"/><rect width="{w}" height="{h}" fill="url(#g)"/>
  {'<rect class="scan" width="%d" height="18" fill="url(#sl)"/>' % w if animated else ''}
</g>
<rect x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="10" fill="none" stroke="{GOLD_DIM}" stroke-opacity=".5"/>
<g fill="none" stroke="{GOLD}" stroke-width="2">
  <path d="M20 46V20H46"/><path d="M{w - 46} 20H{w - 20}V46"/><path d="M20 {h - 46}V{h - 20}H46"/><path d="M{w - 20} {h - 46}V{h - 20}H{w - 46}"/>
</g>"""


def box(x: int, y: int, w: int, label: str, sub: str, hot: bool = False) -> str:
    stroke = GOLD if hot else GOLD_DIM
    fill = f'fill="{GOLD}" fill-opacity=".08"' if hot else f'fill="{BG2}"'
    return (f'<rect x="{x}" y="{y}" width="{w}" height="58" {fill} stroke="{stroke}"/>'
            f'<text class="mono {"gold" if hot else "soft"}" x="{x + 16}" y="{y + 25}" font-size="15" letter-spacing="1.5">{label}</text>'
            f'<text class="mono dim" x="{x + 16}" y="{y + 45}" font-size="12">{sub}</text>')


def arrow(x: int, y1: int, y2: int, label: str) -> str:
    return (f'<path class="flow" d="M{x} {y1}V{y2}" stroke="{GOLD}" stroke-width="1.5" marker-end="url(#ar)"/>'
            f'<text class="mono dim" x="{x + 14}" y="{(y1 + y2) // 2 + 4}" font-size="12">{label}</text>')


def header() -> str:
    w, h = 1280, 340
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-labelledby="t">
<title id="t">pinterest-mcp – multi-user MCP server for the Pinterest API v5</title>
{frame(w, h, animated=True)}
<text class="mono dim" x="64" y="56" font-size="13" letter-spacing="2">MCP SERVER  <tspan class="gold">//</tspan>  PINTEREST API V5</text>
<text class="disp gold" x="58" y="196" font-size="128" font-weight="600" letter-spacing="2">pinterest-mcp</text>
<text class="mono soft" x="64" y="244" font-size="17">One server for the whole team.</text>
<text class="mono soft" x="64" y="270" font-size="17">Every user brings their own Pinterest account.</text>
<text class="mono dim" x="64" y="306" font-size="13" letter-spacing="2">{TOOLS} TOOLS  ·  OAUTH PER USER  ·  AES-256-GCM  ·  DOCKER AMD64 / ARM64</text>
<g>
  {box(856, 42, 336, "MCP CLIENT", "Claude Code · Claude Desktop")}
  {arrow(976, 100, 136, "API key (Bearer)")}
  {box(856, 138, 336, "PINTEREST-MCP", "LAN · Docker · stateless HTTP", hot=True)}
  {arrow(976, 196, 232, "OAuth token, per user")}
  {box(856, 234, 336, "PINTEREST API V5", "boards · pins · analytics")}
</g>
</svg>
"""


def social() -> str:
    w, h = 1280, 640
    stats = [(str(TOOLS), "MCP TOOLS"), ("1:1", "USER : PINTEREST ACCOUNT"),
             ("AES", "256-GCM TOKEN STORE"), ("ARM", "+ AMD64 DOCKER IMAGE")]
    cells = "".join(
        f'<g transform="translate({80 + i * 286} 388)">'
        f'<rect width="262" height="132" fill="{BG2}" stroke="{GOLD_DIM}" stroke-opacity=".7"/>'
        f'<rect width="262" height="3" fill="{GOLD}"/>'
        f'<text class="disp gold" x="22" y="78" font-size="68" font-weight="600">{big}</text>'
        f'<text class="mono dim" x="24" y="110" font-size="13" letter-spacing="1.5">{small}</text></g>'
        for i, (big, small) in enumerate(stats))
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-labelledby="t">
<title id="t">pinterest-mcp – multi-user MCP server for the Pinterest API v5</title>
{frame(w, h, animated=False)}
<text class="mono dim" x="80" y="96" font-size="16" letter-spacing="3">MCP SERVER  <tspan class="gold">//</tspan>  PINTEREST API V5  <tspan class="gold">//</tspan>  OPEN SOURCE (MIT)</text>
<path d="M80 116H1200" stroke="{GOLD_DIM}" stroke-opacity=".4"/>
<text class="disp gold" x="72" y="268" font-size="176" font-weight="600" letter-spacing="3">pinterest-mcp</text>
<text class="mono soft" x="80" y="330" font-size="22">Connect your AI assistant to Pinterest. Self-hosted, multi-user.</text>
{cells}
<text class="mono dim" x="80" y="578" font-size="15" letter-spacing="2">github.com/iTzPNDRA/pinterest-mcp</text>
<text class="mono dim" x="1200" y="578" font-size="15" letter-spacing="2" text-anchor="end">ghcr.io/itzpndra/pinterest-mcp</text>
</svg>
"""


if __name__ == "__main__":
    for name, svg in (("header.svg", header()), ("social-preview.svg", social())):
        (HERE / name).write_text(svg, encoding="utf-8")
        print(f"{name:20} {len(svg.encode()) / 1024:6.1f} KB")
